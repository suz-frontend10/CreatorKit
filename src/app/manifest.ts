import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CreatorKit — Creator Business Studio",
    short_name: "CreatorKit",
    description:
      "Manage brand inquiries, negotiate confidently, track collaborations, deliverables, and payments in one editorial studio.",
    start_url: "/",
    display: "standalone",
    background_color: "#F7F4ED",
    theme_color: "#843C48",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
