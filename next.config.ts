import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next 16 默认启用 Cache Components：静态外壳预渲染，读库部分要求显式用 <Suspense> 包住。
  // 读库的服务端组件必须放在 Suspense 边界内；不写 export const dynamic = 'force-dynamic'（会 500）。
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
