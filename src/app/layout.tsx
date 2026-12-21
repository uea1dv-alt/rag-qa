import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

// 字体：IBM Plex Sans / Mono 负责拉丁字母和数字（UI、指标、引用编号），
// 中文正文和标题走系统衬线/黑体栈（见 globals.css），不下载体积巨大的中文字体子集。
const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: {
    default: "rag-qa · 文档问答",
    template: "%s · rag-qa",
  },
  description: "上传文档，基于检索增强生成带引用的流式回答",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="zh-CN"
      className={`${plexSans.variable} ${plexMono.variable} h-full`}
    >
      <body className="min-h-full">{children}</body>
    </html>
  );
}
