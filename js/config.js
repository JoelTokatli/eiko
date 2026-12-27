// Everything you are likely to change lives here.
export const CONFIG = {
  brand: 'Eiko',                 // working name: check trademark and domain before printing
  chest: 'simbolo',              // chest print: simbolo or nombre
  back: 'nuca',                  // back design: nuca, grande, ventana or frase (see BACKS in textures.js)
  drop: '001',
  price: 32,
  units: 25,
  // International format, digits only, e.g. '584121234567'. Empty = "copy order" fallback.
  whatsapp: '',
  // URL that accepts POST { email }. Empty = the form says it is not connected.
  waitlistEndpoint: '',
  // Set gate to true to lock the store until launchAt (visual lock only, not security).
  gate: false,
  launchAt: '2027-01-29T19:00:00-04:00',
  colors: {
    hueso: { label: 'Hueso', cloth: '#ddd6c8', ink: '#161616' },
    negro: { label: 'Negro', cloth: '#1d1d1f', ink: '#e6e1d6' },
  },
  // Flat garment measurements in cm. The 3D model is built as size M.
  sizes: {
    S:  { chest: 55, length: 68, shoulder: 52, sleeve: 22.5 },
    M:  { chest: 58, length: 70, shoulder: 54, sleeve: 23.5 },
    L:  { chest: 61, length: 72, shoulder: 56, sleeve: 24.5 },
    XL: { chest: 64, length: 74, shoulder: 58, sleeve: 25.5 },
  },
};
