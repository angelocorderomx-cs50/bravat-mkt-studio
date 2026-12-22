import {
  createClient,
  type Session,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { z } from "zod";
import { ApiError } from "./http";
import type { User } from "../types";

const access = "bravat-studio-access";
const refresh = "bravat-studio-refresh";
const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/api",
  maxAge: 14 * 24 * 3600,
};

function database(key: string | undefined) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !key)
    throw new ApiError(503, "Falta configurar Supabase para este proyecto.");
  // Una instancia por solicitud. El cliente privilegiado jamás recibe cookies.
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (url, init) => fetch(url, { ...init, cache: "no-store" }),
    },
  });
}

export function serviceDatabase() {
  return database(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function persist(session: Session) {
  const store = await cookies();
  store.set(access, session.access_token, cookieOptions);
  store.set(refresh, session.refresh_token, cookieOptions);
}

async function member(database: SupabaseClient, session: Session) {
  const { data, error } = await database
    .from("studio_members")
    .select("role")
    .eq("user_id", session.user.id)
    .maybeSingle();
  if (error)
    throw new ApiError(503, "No se pudo validar el acceso al estudio.");
  if (!data || (data.role !== "supervisor" && data.role !== "admin")) {
    throw new ApiError(403, "La cuenta no tiene acceso al estudio.");
  }
  // Esta preferencia es editable. Nunca determina identidad ni permisos.
  const preference = z
    .email()
    .max(320)
    .safeParse(session.user.user_metadata?.studio_notification_email);
  const user: User & { notificationEmail: string } = {
    email: session.user.email ?? "",
    role: data.role,
    notificationEmail: preference.data ?? session.user.email ?? "",
  };
  return { db: database, user, id: session.user.id };
}

export async function login(credentials: { email: string; password: string }) {
  const db = database(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data, error } = await db.auth.signInWithPassword(credentials);
  if (error?.status === 429)
    throw new ApiError(
      429,
      "Espera unos minutos antes de volver a intentarlo.",
    );
  if (error || !data.session)
    throw new ApiError(401, "Revisa tu correo y contraseña.");
  try {
    await member(db, data.session);
  } catch (error) {
    await db.auth.signOut({ scope: "local" });
    throw error;
  }
  await persist(data.session);
  return { ok: true };
}

async function restore() {
  const db = database(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const store = await cookies();
  const access_token = store.get(access)?.value;
  const refresh_token = store.get(refresh)?.value;
  const missing = new ApiError(401, "Inicia sesión para continuar.");
  if (!access_token || !refresh_token) throw missing;
  // setSession consulta a Auth y renueva el token vencido antes de leer por RLS.
  const { data, error } = await db.auth.setSession({
    access_token,
    refresh_token,
  });
  if (error || !data.session) throw missing;
  // Renovar antes de que las lecturas paralelas de Supabase roten la sesión.
  let session = data.session;
  if (session.expires_in <= 120 && session.refresh_token === refresh_token) {
    const renewed = await db.auth.refreshSession({ refresh_token });
    if (renewed.error || !renewed.data.session) throw missing;
    session = renewed.data.session;
  }
  if (
    session.access_token !== access_token ||
    session.refresh_token !== refresh_token
  ) {
    await persist(session);
  }
  return { db, session };
}

export async function authorized() {
  const { db, session } = await restore();
  return member(db, session);
}

const email = z.string().trim().toLowerCase().pipe(z.email().max(320));
export const accountChange = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("password"),
    password: z
      .string()
      .min(12)
      .max(72)
      .refine(
        (value) => value.trim().length >= 12 && Buffer.byteLength(value) <= 72,
      ),
  }),
  z.strictObject({
    type: z.literal("email"),
    email,
    currentPassword: z.string().min(1).max(1024),
  }),
  z.strictObject({ type: z.literal("notifications"), email }),
]);

export async function updateAccount(change: z.infer<typeof accountChange>) {
  const { db, session } = await restore();
  const { id, user } = await member(db, session);
  if (change.type === "password") {
    // Renovar un token o entrar desde otro equipo no reinicia los 30 minutos.
    const { data } = await db.auth.getClaims(session.access_token);
    const now = Math.floor(Date.now() / 1000);
    const recent =
      data?.claims.sub === id &&
      data.claims.amr?.some(
        (entry) =>
          typeof entry !== "string" &&
          entry.method === "password" &&
          entry.timestamp <= now + 30 &&
          entry.timestamp > now - 1800,
      );
    if (!recent) {
      throw new ApiError(
        403,
        "Cierra sesión y vuelve a entrar para cambiar tu contraseña.",
      );
    }
  }
  if (change.type === "email") {
    if (user.email.toLowerCase() === change.email)
      throw new ApiError(400, "Esa ya es tu dirección de acceso.");
    // Verificar la contraseña de la cuenta activa, nunca de una identidad
    // proporcionada por el formulario. La sesión de prueba se revoca al salir.
    const check = database(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    const { data, error } = await check.auth.signInWithPassword({
      email: user.email,
      password: change.currentPassword,
    });
    if (error?.status === 429)
      throw new ApiError(
        429,
        "Espera unos minutos antes de volver a intentarlo.",
      );
    if (data.session) await check.auth.signOut({ scope: "local" });
    if (error || !data.session || data.user?.id !== id)
      throw new ApiError(403, "Revisa tu contraseña actual.");
  }
  const { error } = await db.auth.updateUser(
    change.type === "password"
      ? { password: change.password }
      : change.type === "email"
        ? { email: change.email }
        : { data: { studio_notification_email: change.email } },
    change.type === "email"
      ? {
          emailRedirectTo: new URL(
            "/ajustes",
            process.env.NEXT_PUBLIC_APP_URL ||
              "https://bravat-mkt-studio.vercel.app",
          ).href,
        }
      : undefined,
  );
  if (error?.status === 429)
    throw new ApiError(
      429,
      "Espera unos minutos antes de volver a intentarlo.",
    );
  if (error) {
    const message = {
      email:
        "No se pudo solicitar la confirmación. Revisa la dirección y la configuración de envío de correo.",
      password: "Prueba con una contraseña más segura y distinta de la actual.",
      notifications: "No se pudo guardar el correo para avisos.",
    };
    throw new ApiError(400, message[change.type]);
  }
  return { ok: true };
}

export async function logout() {
  try {
    const { db } = await restore();
    const { error } = await db.auth.signOut({ scope: "local" });
    if (error)
      throw new ApiError(
        503,
        "Se cerró la sesión local. No se pudo revocar la sesión en Supabase.",
      );
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  } finally {
    const store = await cookies();
    store.set(access, "", { ...cookieOptions, maxAge: 0 });
    store.set(refresh, "", { ...cookieOptions, maxAge: 0 });
  }
  return { ok: true };
}
