import { AcceptInvitation } from "@/components/AcceptInvitation";
import Home from "../page";
export const dynamicParams = false;
export function generateStaticParams() {
  return [
    "aprobaciones",
    "pipeline",
    "calendario",
    "tendencias",
    "agentes",
    "marca",
    "ajustes",
    "invitacion",
  ].map((section) => ({ section }));
}
export default async function Section({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (await params).section === "invitacion" ? (
    <AcceptInvitation />
  ) : (
    <Home />
  );
}
