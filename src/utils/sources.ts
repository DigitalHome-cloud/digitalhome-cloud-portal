/**
 * Which configuration a page opens with: the option the address names
 * (?option=, from Scenarios), else the newest open option, where the work is,
 * else the live one. A to-be scenario is opened only when asked for (darkfactory
 * ADR 0036): the as-is goes on being recorded next to it.
 */
export interface Pickable { id: string; option: boolean; scenario?: boolean }
export const startWith = (list: Pickable[], search = typeof window === "undefined" ? "" : window.location.search): string => {
  const asked = new URLSearchParams(search).get("option");
  return list.find((x) => x.id === asked)?.id
    ?? [...list].reverse().find((x) => x.option && !x.scenario)?.id ?? list.find((x) => !x.option)?.id ?? list[0]?.id ?? "";
};
