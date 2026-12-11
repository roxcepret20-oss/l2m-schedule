/** @type {import('next').NextConfig} */
// Image files keep their names when edited, so cache for a day (and serve stale for a week while
// revalidating) instead of "immutable".
const STATIC_CACHE = "public, max-age=86400, stale-while-revalidate=604800";

// The /alt-server pages are open. Set ALT_SERVER_CLOSED to true to close them again (visitors are then sent to /forbidden-page).
const ALT_SERVER_CLOSED = false;

const nextConfig = {
  /* config options here */
  reactCompiler: true,
  async redirects() {
    if (!ALT_SERVER_CLOSED) return [];
    return [
      { source: "/alt-server", destination: "/forbidden-page", permanent: false },
      { source: "/alt-server/pipeline", destination: "/forbidden-page", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:file(.+\\.(?:png|jpg|jpeg|webp|svg|ico))",
        headers: [{ key: "Cache-Control", value: STATIC_CACHE }],
      },
      {
        source: "/noka_theme/:path*",
        headers: [{ key: "Cache-Control", value: STATIC_CACHE }],
      },
    ];
  },
};

export default nextConfig;
