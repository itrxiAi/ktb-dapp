import { Metadata, Viewport } from "next";
import "./css/style.css";

export const metadata: Metadata = {
  title: "KTB",
  description: "KTB DApp on Polygon",
  icons: {
    icon: "/images/favicon.ico",
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  minimumScale: 1,
  userScalable: false
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
            // 禁用手势缩放事件
            document.addEventListener('gesturestart', function(e) {
              e.preventDefault();
            }, { passive: false });
            
            document.addEventListener('gesturechange', function(e) {
              e.preventDefault();
            }, { passive: false });
            
            document.addEventListener('gestureend', function(e) {
              e.preventDefault();
            }, { passive: false });

            // 对齐原站 uni-app rem 弹性布局：375px 宽时根字号 16px，
            // 320-960px 宽度区间随屏宽线性缩放，超过 960px 后固定为 16px
            (function() {
              function applyRootFont() {
                var w = Math.min(window.innerWidth, document.documentElement.clientWidth) || 375;
                var a = w <= 960 ? w : 375;
                document.documentElement.style.fontSize = (a / 23.4375) + 'px';
              }
              applyRootFont();
              document.addEventListener('DOMContentLoaded', applyRootFont);
              window.addEventListener('load', applyRootFont);
              window.addEventListener('resize', applyRootFont);
            })();
          `,
          }}
        />
      </head>
      <body
        className={`font-aspekta antialiased bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100 tracking-tight`}
      >
        {children}
      </body>
    </html>
  );
}
