// El archivo que se eligió en una pantalla y corresponde a otra: se abre ahí sin volver a elegirlo.
let archivo = null;

export const llevarArchivo = (file) => { archivo = file; };
export const archivoEnCamino = () => archivo;
