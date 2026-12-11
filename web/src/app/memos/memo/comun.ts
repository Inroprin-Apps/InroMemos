import type { Evento, Linea, Memo } from "@/modules/memos/infrastructure/memos";

// Lo que comparten las piezas del memo.

/** Un memo con sus líneas de pago y su bitácora, como lo lee la pantalla. */
export type Datos = { memo: Memo; lineas: Linea[]; eventos: Evento[] };

/** La etiqueta chica en mayúsculas sobre cada campo. */
export const etiqueta = "mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3";
