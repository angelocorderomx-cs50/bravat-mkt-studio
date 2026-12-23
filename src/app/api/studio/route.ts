import { explore } from "../../../lib/server/explore";
import { after } from "next/server";
import { reconcileBuffer } from "../../../lib/server/bufferStudio";
import { queueFeedback } from "../../../lib/server/queueFeedback";
import { checkModels } from "../../../lib/server/modelCheck";
import { actionBody } from "../../../lib/server/contracts";
import { studioData } from "../../../lib/server/data";
import { endpoint, readBody } from "../../../lib/server/http";
import { uploadLogo } from "../../../lib/server/logos";
import {
  changeReference,
  referenceGallery,
} from "../../../lib/server/references";
import { authorized } from "../../../lib/server/session";
import { configuration, mutate } from "../../../lib/server/workflow";

export const maxDuration = 300;

export function GET(request: Request) {
  return endpoint(request, async () => {
    const { db, user } = await authorized();
    const params = new URL(request.url).searchParams;
    const brand = params.get("references");
    if (brand !== null)
      return referenceGallery(brand, user.role, params.get("page"));
    const data = await studioData(db);
    const bravat = data.brands.find((b) => b.active && b.slug === "bravat");
    if (
      bravat &&
      data.pieces.some(
        (p) =>
          p.status === "scheduled" &&
          p.brand_id === bravat.id &&
          p.buffer_selected_channels?.length,
      )
    ) {
      after(async () => {
        try {
          await reconcileBuffer(data.pieces, bravat.id);
        } catch {
          console.warn("Studio · No se pudo consultar el estado en Buffer.");
        }
      });
    }
    return { data, user, connections: configuration() };
  });
}

export function POST(request: Request) {
  const started = Date.now();
  return endpoint(request, async () => {
    const { id, user } = await authorized();
    const params = new URL(request.url).searchParams;
    const brand = params.get("references");
    if (brand !== null) return changeReference(request, brand, user.role);
    if (params.has("explore")) return explore(request, id);
    if (params.get("check") === "gemini") return checkModels();
    const logo = params.get("logo");
    if (logo !== null) return uploadLogo(request, user.role, logo);
    const action = await readBody(request, actionBody);
    const saved = await mutate(id, user.role, action);
    if (action.type === "review" && action.action !== "approved")
      queueFeedback(started, action.piece_id);
    return saved;
  });
}
