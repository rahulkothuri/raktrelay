import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "RaktRelay", short_name: "RaktRelay", description: "Find blood and give blood near you in India.", start_url: "/", display: "standalone", background_color: "#fffbfb", theme_color: "#fffbfb",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }] };
}
