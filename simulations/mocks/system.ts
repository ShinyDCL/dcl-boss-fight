// ~system/* modules (the runtime's) are not reached by the code the simulations run; anything that does reach one
// fails loudly.
export function movePlayerTo() {
  throw new Error('~system call in a simulation')
}
