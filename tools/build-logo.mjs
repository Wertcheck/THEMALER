// Draws the THEMALER wordmark as vectors, traced from the owner's artwork (assets/source/logo.png), no font involved.
import { writeFileSync } from 'node:fs';

const INK = '#0e0d0c';
const PAPER = '#f6f2ea';
const ACCENT = '#ffb900';
const T = 'M54 49H234V109H177V374H107V109H54Z';
const THE = `${T}M252 49H322V176H374V49H444V374H374V239H322V374H252ZM469 49H628V109H536V172H613V239H536V309H628V375H469Z`;
const MALER = 'M678 50H759L808 202L859 50H941V375H874V196L833 324H785L744 196V375H678Z'
  + 'M950 375L1021 50H1101L1173 375H1100L1090 313H1029L1019 375ZM1039 255H1081L1060 125Z'
  + 'M1186 50H1255V311H1339V375H1186Z'
  + 'M1358 49H1513V110H1426V175H1501V241H1426V311H1514V375H1358Z'
  + 'M1535 49H1644C1700 51 1728 88 1728 149C1728 195 1710 226 1682 241L1730 375H1652L1616 257H1602V375H1535ZM1602 108V197H1622C1644 197 1656 184 1656 153C1656 124 1645 108 1622 108Z';

const svg = (letters) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1828 420" role="img" aria-label="THEMALER"><path fill="${ACCENT}" d="M0 0H661V420H0Z"/><path fill="${INK}" d="${THE}"/><path fill="${letters}" fill-rule="evenodd" d="${MALER}"/><circle cx="1785" cy="336.5" r="42.5" fill="${ACCENT}"/></svg>\n`;
const write = (name, text) => writeFileSync(new URL(`../public/${name}`, import.meta.url), text);
write('logo.svg', svg(INK));
write('logo-light.svg', svg(PAPER));
write('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="14" fill="${ACCENT}"/><path transform="translate(22.6 5.5) scale(.26)" fill="${INK}" d="${T}"/></svg>\n`);
