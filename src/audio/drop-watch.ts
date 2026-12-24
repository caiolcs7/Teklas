/**
 * Decide quando o aparelho não dá conta do menor buffer: três falhas dentro de um minuto, com o som já carregado.
 * Falhas soltas (abrir o app, baixar sons, o Windows ocupado um instante) não contam: antes, três ao longo de horas
 * deixavam o app no buffer maior para sempre.
 */
export class DropWatch {
  private at: number[] = [];
  constructor(private from = Infinity) {}
  /** sons prontos: passa a valer 5 s depois */
  ready(now: number): void { this.from = now + 5000; }
  add(now: number): boolean {
    if (now < this.from) return false;
    this.at = this.at.filter((t) => now - t < 60_000); this.at.push(now);
    return this.at.length >= 3;
  }
}
