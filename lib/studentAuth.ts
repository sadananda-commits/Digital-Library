/* Student PINs are exactly 4 digits. */
export const PIN_LENGTH = 4;
export const validPin = (p: string) => /^\d{4}$/.test(p);
