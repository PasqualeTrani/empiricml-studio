import type { EtlEdge } from './types';
export type CustomInput = { edgeId: string; argument: string };
const keywords = new Set(
  'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield pl'.split(
    ' ',
  ),
);
export function argumentNames(names: string[]) {
  const used = new Set<string>();
  return names.map((name) => {
    let base = name.normalize('NFKC').replace(/[^\p{ID_Continue}]/gu, '_');
    if (!base || !/^[\p{ID_Start}_]/u.test(base)) base = `dataflow_${base}`;
    if (keywords.has(base)) base += '_';
    let argument = base,
      suffix = 2;
    while (used.has(argument)) argument = `${base}_${suffix++}`;
    used.add(argument);
    return argument;
  });
}
export function customParameters(
  edges: EtlEdge[],
  flows: { id: string; name: string }[],
) {
  const arguments_ = argumentNames(
    edges.map(
      (edge) =>
        flows.find((flow) => flow.id === edge.source)?.name || 'dataflow',
    ),
  );
  const inputs = edges.map((edge, index) => ({
    edgeId: edge.id,
    argument: arguments_[index],
  }));
  return {
    inputs,
    code: `def custom_function(\n${arguments_.map((name) => `    ${name}: pl.LazyFrame,`).join('\n')}\n) -> pl.LazyFrame:\n    return  # Return a LazyFrame.\n`,
  };
}
