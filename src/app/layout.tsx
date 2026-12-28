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
            (function(){
              if (!Object.hasOwn) Object.hasOwn = function(o, k){ return Object.prototype.hasOwnProperty.call(o, k); };
              if (!Object.fromEntries) Object.fromEntries = function(iter){ var o = {}; for (var i = 0; i < iter.length; i++) o[iter[i][0]] = iter[i][1]; return o; };
              if (!String.prototype.replaceAll) String.prototype.replaceAll = function(s, r){ return this.split(s).join(r); };
              if (!Array.prototype.at) Array.prototype.at = function(n){ n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this[n]; };
              if (!String.prototype.at) String.prototype.at = function(n){ n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this.charAt(n); };
            })();
            `
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
            (function(){
              function send(payload){
                try{
                  payload.url = location.href;
                  payload.ua = navigator.userAgent;
                  payload.ts = new Date().toISOString();
                  var data = JSON.stringify(payload);
                  if (navigator.sendBeacon) navigator.sendBeacon('/api/log/client-error', new Blob([data], {type:'text/plain'}));
                  else fetch('/api/log/client-error', {method:'POST', body:data, keepalive:true});
                }catch(e){}
              }
              window.addEventListener('error', function(e){
                send({type:'error', message:String(e.message||''), source:String(e.filename||''), line:e.lineno||0, col:e.colno||0, stack:(e.error&&e.error.stack)?String(e.error.stack).slice(0,2000):''});
              }, true);
              window.addEventListener('unhandledrejection', function(e){
                var r = e.reason;
                send({type:'unhandledrejection', message:String(r&&r.message||r), stack:(r&&r.stack)?String(r.stack).slice(0,2000):''});
              });
            })();
            `
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
            (function(){
              if (!/[?&]debug(=1)?(&|$)/.test(location.search)) return;
              var errors = window.__ktbDebugErrors = [];
              function record(type, message, stack){
                errors.push({ type: type, message: message, stack: stack, time: new Date().toISOString() });
              }
              window.addEventListener('error', function(e){
                record('error', String(e.message||''), e.error && e.error.stack ? String(e.error.stack) : '');
              }, true);
              window.addEventListener('unhandledrejection', function(e){
                var r = e.reason;
                record('unhandledrejection', String(r && r.message || r), r && r.stack ? String(r.stack) : '');
              });
              var s = document.createElement('script');
              s.src = 'https://cdn.jsdelivr.net/npm/eruda';
              s.onload = function(){
                if (!window.eruda) return;
                window.eruda.init();
                errors.forEach(function(item){
                  console.error('[KTB debug]', item.type, item.message, item.stack || '');
                });
              };
              s.onerror = function(){
                console.error('[KTB debug] eruda load failed');
              };
              document.head.appendChild(s);
            })();
            `
          }}
        />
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
