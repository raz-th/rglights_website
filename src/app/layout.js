import { Alegreya, Inter } from "next/font/google";
import "./globals.css";
import { site } from "./config";

// Alegreya: serif cald, de carte, cu ș și ț desenate corect.
const alegreya = Alegreya({
  variable: "--font-title",
  subsets: ["latin", "latin-ext"],
});

const inter = Inter({
  variable: "--font-body",
  subsets: ["latin", "latin-ext"],
});

export const metadata = {
  title: `${site.brand}: tablouri luminoase din fotografia ta`,
  description:
    "Stins, e un relief alb. Aprins, e chipul cuiva drag. Tablouri luminoase făcute la comandă, din fotografia ta.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ro" className={`${alegreya.variable} ${inter.variable}`}>
      <body>{children}</body>
    </html>
  );
}
