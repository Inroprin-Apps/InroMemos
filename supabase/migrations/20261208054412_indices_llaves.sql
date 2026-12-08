-- Índices para las llaves foráneas que no tenían (aviso del asesor de
-- Supabase «unindexed foreign keys»). Sin índice, borrar o cambiar una
-- fila referida (una persona, un memo, una unidad) obliga a recorrer
-- toda la tabla que la referencia, y los filtros por esas columnas
-- también. Son tablas chicas hoy; con uso diario dejan de serlo.
create index if not exists cuentas_bancarias_memo on public.cuentas_bancarias (memo_id);
create index if not exists interarea_unidad on public.interarea (unidad_id);
create index if not exists irps_jefe on public.irps (jefe_dni);
create index if not exists lineas_pago_concepto on public.lineas_pago (concepto_id);
create index if not exists lineas_pago_empresa_pagadora on public.lineas_pago (empresa_pagadora_id);
create index if not exists lineas_pago_proyecto on public.lineas_pago (proyecto_id);
create index if not exists memo_sustentos_subido_por on public.memo_sustentos (subido_por);
create index if not exists memo_sustentos_sustento on public.memo_sustentos (sustento_id);
create index if not exists memos_aprobado_por on public.memos (aprobado_por);
create index if not exists memos_empresa on public.memos (empresa_id);
create index if not exists memos_proyecto on public.memos (proyecto_id);
create index if not exists memos_tipo on public.memos (tipo_codigo);
create index if not exists miembros_unidad_unidad on public.miembros_unidad (unidad_id);
create index if not exists permisos_tipo_tipo on public.permisos_tipo (tipo_codigo);
create index if not exists permisos_tipo_unidad on public.permisos_tipo (unidad_id);
create index if not exists proyectos_propuesto_por on public.proyectos (propuesto_por);
create index if not exists rendiciones_memo_entrega on public.rendiciones (memo_entrega_id);
create index if not exists solicitudes_memo_atendida_por on public.solicitudes_memo (atendida_por);
create index if not exists solicitudes_memo_memo on public.solicitudes_memo (memo_id);
create index if not exists solicitudes_memo_tipo on public.solicitudes_memo (tipo_codigo);
create index if not exists suplantaciones_como on public.suplantaciones (como_id);
create index if not exists sustentos_tipo_tipo on public.sustentos_tipo (tipo_codigo);
create index if not exists unidades_area on public.unidades (area_id);
create index if not exists valoraciones_memo on public.valoraciones (memo_id);
create index if not exists valoraciones_persona on public.valoraciones (persona_id);
create index if not exists valoraciones_rendicion on public.valoraciones (rendicion_id);
create index if not exists valoraciones_unidad on public.valoraciones (unidad_id);
