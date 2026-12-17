import type { Metadata } from "next";
import {
  Figtree,
  Libre_Bodoni,
  Playfair_Display,
  Cormorant_Garamond,
  Lora,
  Roboto_Slab,
  Outfit,
  Inter,
  Lato,
  Open_Sans,
  Roboto,
  Poppins,
} from "next/font/google";
import "./globals.css";
import { DisableNumberWheel } from "@/components/ui/disable-number-wheel";

const figtree = Figtree({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-sans",
});

const libreBodoni = Libre_Bodoni({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-libre-bodoni" });
const playfairDisplay = Playfair_Display({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-playfair" });
const cormorantGaramond = Cormorant_Garamond({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-cormorant" });
const lora = Lora({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-lora" });
const robotoSlab = Roboto_Slab({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-roboto-slab" });
const outfit = Outfit({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-outfit" });
const inter = Inter({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-inter" });
const lato = Lato({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-lato" });
const openSans = Open_Sans({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-open-sans" });
const roboto = Roboto({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-roboto" });
const poppins = Poppins({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-poppins" });

const certFontVariables = [
  libreBodoni.variable,
  playfairDisplay.variable,
  cormorantGaramond.variable,
  lora.variable,
  robotoSlab.variable,
  outfit.variable,
  inter.variable,
  lato.variable,
  openSans.variable,
  roboto.variable,
  poppins.variable,
].join(" ");

export const metadata: Metadata = {
  title: {
    default: "EDUMIN | Aula Virtual",
    template: "%s | EDUMIN",
  },
  description: "La plataforma de aprendizaje de EDUMIN.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.png", type: "image/png", sizes: "1254x1254" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      className={`${figtree.variable} ${certFontVariables} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var mode = localStorage.getItem('edumin_theme_mode') || localStorage.getItem('edumin_theme');
                  if (!mode) {
                    var m = document.cookie.match(new RegExp('(^| )edumin_theme=([^;]+)'));
                    if (m) mode = m[2];
                  }
                  if (!mode) mode = 'sistema';
                  var isDark = false;
                  if (mode === 'claro') {
                    isDark = false;
                  } else if (mode === 'oscuro') {
                    isDark = true;
                  } else {
                    // Modo 'sistema' (por defecto automático)
                    isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
                  }
                  var root = document.documentElement;
                  if (isDark) {
                    root.classList.add('dark');
                    root.setAttribute('data-theme', 'oscuro');
                  } else {
                    root.classList.remove('dark');
                    root.setAttribute('data-theme', 'claro');
                  }
                  root.setAttribute('data-theme-mode', mode);
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col font-sans bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100" suppressHydrationWarning>
        <DisableNumberWheel />
        {children}
      </body>
    </html>
  );
}
