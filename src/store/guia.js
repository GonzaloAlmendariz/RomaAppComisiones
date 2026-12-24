import { useSyncExternalStore } from 'react';
import { alCambiarMemoria, memoriaPersonal } from './memoria.js';

// Preguntas que la guía no supo responder y la persona anotó para completarla. Quedan en este equipo,
// o en la cuenta si es la versión web, fuera de los datos y de sus copias, y salen solo si ella las copia.
const CLAVE = 'romaapp:guia-anotadas';
const TOPE = 50;
const leer = () => { try { const v = JSON.parse(memoriaPersonal()?.getItem(CLAVE) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

let anotadas = leer();
const oyentes = new Set();
const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f); };
const poner = (nuevas) => {
  anotadas = nuevas;
  try { memoriaPersonal()?.setItem(CLAVE, JSON.stringify(nuevas)); } catch { /* sin almacenamiento: queda en memoria */ }
  oyentes.forEach((f) => f());
};

alCambiarMemoria((clave) => { if (clave === null || clave === CLAVE) { anotadas = leer(); oyentes.forEach((f) => f()); } });

export const anotarPregunta = (texto) => { const t = texto.trim(); if (t && !anotadas.includes(t)) poner([t, ...anotadas].slice(0, TOPE)); };
export const borrarAnotadas = () => poner([]);
export const useAnotadas = () => useSyncExternalStore(suscribir, () => anotadas);
