-- Tipo exclusivo "Superclube" (D-034), pedido do Rodrigo em 10/12/2026.
-- Em arquivo próprio: um valor novo de enum só pode ser usado depois que esta
-- transação terminar (a regra e o índice estão na migração seguinte).
alter type public.organization_type add value if not exists 'superclub';
