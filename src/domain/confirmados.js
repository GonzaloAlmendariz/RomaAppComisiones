// Avisos que la persona ya respondió con «Está bien» o su equivalente: periodo.confirmados = { [clave]: valor }.
// El valor es el dato que se vio al responder. Si después cambia, la respuesta deja de valer y el aviso vuelve.

export const estaConfirmado = (periodo, clave, valor) => periodo.confirmados?.[clave] === valor;
