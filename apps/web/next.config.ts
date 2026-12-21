import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return ['/auth/:path*','/account/:path*','/login'].map(source=>({source,headers:[
      {key:'Referrer-Policy',value:'no-referrer'},
      {key:'Cache-Control',value:'private, no-store, max-age=0'},
      {key:'X-Robots-Tag',value:'noindex, nofollow'},
    ]}));
  },
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
