import { NextResponse } from "next/server";
import { z } from "zod";
import {
  artDirectorSpecSchema,
  generateBackgroundLayer,
  loadBrandDesignTokens,
} from "@/lib/agents/artDirector";
import { renderArtworkToPng } from "@/lib/server/renderPng";
import { ApiError, readBody } from "@/lib/server/http";
import { authorized, serviceDatabase } from "@/lib/server/session";
import type { Brand } from "@/lib/types";

const requestSchema = z.strictObject({
  brand_id: z.uuid(),
  spec: artDirectorSpecSchema,
  response_format: z.enum(["png", "json"]).default("png"),
  generate_background: z.boolean().default(false),
});

export async function POST(request: Request) {
  try {
    const { user } = await authorized();
    const input = await readBody(request, requestSchema, 32_768);
    const db = serviceDatabase();

    const { data: brandRow, error } = await db
      .from("brands")
      .select("*")
      .eq("id", input.brand_id)
      .eq("active", true)
      .single();

    if (error || !brandRow) {
      throw new ApiError(404, "La marca solicitada no está disponible.");
    }
    const brand = brandRow as Brand;
    const tokens = await loadBrandDesignTokens(db, brand);

    const bg = input.generate_background
      ? await generateBackgroundLayer(
          input.spec.background_asset_prompt,
          input.spec.format,
        )
      : null;

    const rendered = await renderArtworkToPng({
      spec: input.spec,
      tokens,
      brandName: brand.name,
      backgroundBuffer: bg?.buffer ?? null,
    });

    if (input.response_format === "json") {
      return NextResponse.json({
        ok: true,
        requested_by: user.email,
        width: rendered.width,
        height: rendered.height,
        engine: rendered.engine,
        contrast_ratio: rendered.contrastRatio,
        html: rendered.html,
        png_data_url: `data:image/png;base64,${rendered.png.toString("base64")}`,
      });
    }

    return new NextResponse(new Uint8Array(rendered.png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
        "X-Artwork-Engine": rendered.engine,
        "X-Artwork-Dimensions": `${rendered.width}x${rendered.height}`,
      },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "No se pudo renderizar el arte en el servidor." },
      { status: 500 },
    );
  }
}
