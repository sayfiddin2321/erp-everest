import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EVEREST MEBEL — ERP & Do'kon",
    short_name: "EVEREST ERP",
    description: "EVEREST MEBEL savdo, ombor, kassa va filiallar boshqaruv tizimi.",
    start_url: "/erp/login",
    scope: "/",
    display: "standalone",
    background_color: "#121315",
    theme_color: "#E51D2A",
    orientation: "any",
    lang: "uz",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
