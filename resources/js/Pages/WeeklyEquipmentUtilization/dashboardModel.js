import {
 FaIndustry,
 FaBolt,
 FaTachometerAlt,
 FaPowerOff,
 FaClipboardCheck,
} from "react-icons/fa";

import { pct, num } from "./data";

export const ORANGE = "#FFC000";
export const GREEN = "#00B050";

export const EQ = [
 {
   key: "air",
   card: "AIR COMPRESSOR",
   name: "AIR COMPRESSOR",
   unit: "(m3 / min)",
   color: ORANGE,
   say: "Air compressor",
   image: "/images/aircompressor.png",
 },
 {
   key: "vac",
   card: "VACUUM PUMP",
   name: "VACUUM PUMP",
   unit: "(m3 / min)",
   color: GREEN,
   say: "Vacuum pump",
   image: "/images/vacuumpump.jpg",
 },
 {
   key: "chiller",
   card: "CHILLERS",
   name: "CHILLER",
   unit: "(TR)",
   color: ORANGE,
   say: "Chiller",
   image: "/images/chiller.png",
 },
 {
   key: "gen",
   card: "GENERATOR SET",
   name: "GENSET",
   unit: "(KW)",
   color: GREEN,
   say: "Genset",
   image: "/images/generatorset.jpg",
 },
];

export const SUMMARY = [
 {
   label: "TOTAL CAPACITY",
   get: (e) => num(e.capacity),
   Icon: FaIndustry,
 },
 {
   label: "CURRENT CONSUMPTION",
   get: (e) => num(e.used),
   Icon: FaBolt,
 },
 {
   label: "TOTAL UTILIZATION",
   get: (e) => pct(e.util),
   Icon: FaTachometerAlt,
 },
 {
   label: "RUNNING / STANDBY",
   get: (e) => (e.key === "gen" ? `${e.total}X 1 MVA STANDBY` : e.running),
   Icon: FaPowerOff,
 },
 {
   label: "REMARKS",
   get: (e) => e.remarks,
   Icon: FaClipboardCheck,
 },
];

export const buildList = (data) =>
 EQ.map((e) => {
   const t = data.equipment[e.key];

   return {
     ...t,
     ...e,
     diff: t.util == null || t.last == null ? null : t.util - t.last,
   };
 });

export const insightFor = (e) => {
 if (e.util == null) {
   return `${e.say}: no complete verified data for this week.`;
 }

 if (e.diff == null) {
   return `${e.say} utilization is at ${pct(e.util)}.`;
 }

 if (Math.abs(e.diff) < 0.00005) {
   return `${e.say} utilization is unchanged at ${pct(e.util)}.`;
 }

 const size = Math.abs(e.diff) < 0.05 ? "slightly " : "";
 const way = e.diff < 0 ? "decreased" : "increased";

 return `${e.say} utilization ${size}${way} by ${num(Math.abs(e.diff) * 100)} points from last week.`;
};
