/** One preset of *Agregar tallas* in the product editor (STO-001-S14, FR-STO-001.13). */
export type SizePreset = { id: string; label: string; sizes: readonly string[] };

export const SIZES_UNIFORM = ['4', '6', '8', '10', '12', '14', '16'] as const;
export const SIZES_LETTERS = ['S', 'M', 'L', 'XL'] as const;
export const SIZE_SINGLE = 'Única';

/** The presets of the editor, shared with the starter template so both name sizes the same way. */
export const SIZE_PRESETS: readonly SizePreset[] = [
  { id: 'uniforme', label: 'Tallas de uniforme (4–16)', sizes: SIZES_UNIFORM },
  { id: 'slml', label: 'S · M · L · XL', sizes: SIZES_LETTERS },
  { id: 'unica', label: 'Única', sizes: [SIZE_SINGLE] },
];

/** Sizes of the template's clothing: 4–14 plus S · M · L · XL (STO-001-S06). */
export const TEMPLATE_CLOTHING_SIZES: readonly string[] = [...SIZES_UNIFORM.filter((s) => s !== '16'), ...SIZES_LETTERS];

export type StoreTemplateCategory = {
  name: string;
  products: readonly { name: string; sizes: readonly string[] }[];
};

/** FR-STO-001.14: the starter template of a school store, the same for every school. Order matters. */
export const STORE_TEMPLATE: readonly StoreTemplateCategory[] = [
  {
    name: 'Uniformes',
    products: ['Polo de diario', 'Pantalón', 'Falda', 'Suéter', 'Uniforme de educación física'].map((name) => ({
      name,
      sizes: TEMPLATE_CLOTHING_SIZES,
    })),
  },
  {
    name: 'Útiles',
    products: ['Agenda escolar', 'Lonchera', 'Útiles básicos'].map((name) => ({ name, sizes: [SIZE_SINGLE] })),
  },
];

/** Product names of the template, in order. */
export const STORE_TEMPLATE_PRODUCT_COUNT = STORE_TEMPLATE.reduce((n, c) => n + c.products.length, 0);

/** Names are compared trimmed and ignoring case and accents: "utiles" matches "Útiles". */
export function templateKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase();
}
