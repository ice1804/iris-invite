import "./scripts/stage-public.mjs";

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  async rewrites() {
    return [{ source: "/", destination: "/invitation.html" }];
  }
};

export default nextConfig;
