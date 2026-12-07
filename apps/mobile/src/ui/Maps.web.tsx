/**
 * The web build has no native map. It is a development and verification tool
 * (see README.md), so it draws the plain maps: the same marks at their
 * positions, which is enough to judge the layout around them.
 */
export { PlainExactMap as ExactMap, PlainMap as PriceMap } from "./PlainMap.tsx";
