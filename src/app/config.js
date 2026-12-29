// TODO: completează datele reale. Marcajele cu [ ] apar vizibil pe pagină.
export const site = {
  brand: "RGlights",
  // Format internațional, doar cifre: 407xxxxxxxx. Cât timp e gol, butonul de WhatsApp e dezactivat.
  whatsapp: "",
};

// Variantele dintre care alege clientul la comandă
export const powerOptions = ["Pe baterii", "Cu fir"];

// Comune tuturor ramelor. Prețul și dimensiunile fiecăreia sunt în comanda/frames.js.
export const details = [
  // atOrder: la comandă nu mai apare în listă, pentru că se alege acolo
  { label: "Alimentare", value: "Pe baterii sau cu fir, la alegere", atOrder: true },
  { label: "Gata în", value: "[TERMEN]" },
  { label: "Livrare", value: "[LIVRARE]" },
];
