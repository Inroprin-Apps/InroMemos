-- Las líneas de una planilla de movilidad (o una DJ): cada viaje con su
-- fecha, motivo, destino y monto. No van en la hoja final, pero sirven para
-- revisar que sumen el total y para saber a qué fue cada gasto.
-- [{"fecha": "2026-09-15", "motivo": "…", "destino": "…", "monto": 10}, …]

alter table public.comprobantes
  add column detalle jsonb not null default '[]'::jsonb
  constraint comprobantes_detalle_lista check (jsonb_typeof(detalle) = 'array' and jsonb_array_length(detalle) <= 60);
