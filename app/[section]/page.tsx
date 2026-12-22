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
  ].map((section) => ({ section }));
}
export { default } from "../page";
