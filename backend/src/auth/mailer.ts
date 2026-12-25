import nodemailer from 'nodemailer';
import type { Config } from '../config.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(msg: MailMessage): Promise<void>;
}

/** Desarrollo: el correo se imprime en consola. `loadConfig` lo prohíbe en producción. */
export class ConsoleMailer implements Mailer {
  async send(msg: MailMessage) {
    console.info(`\n[correo de desarrollo] Para: ${msg.to}\nAsunto: ${msg.subject}\n\n${msg.text}\n`);
  }
}

/** Pruebas: guarda los correos para inspeccionarlos. */
export class CapturingMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  async send(msg: MailMessage) {
    this.sent.push(msg);
  }
}

export class SmtpMailer implements Mailer {
  private readonly transport;
  constructor(
    smtpUrl: string,
    private readonly from: string,
  ) {
    this.transport = nodemailer.createTransport(smtpUrl);
  }
  async send(msg: MailMessage) {
    await this.transport.sendMail({ from: this.from, to: msg.to, subject: msg.subject, text: msg.text });
  }
}

export function createMailer(config: Config): Mailer {
  if (config.MAIL_TRANSPORT === 'smtp' && config.SMTP_URL) return new SmtpMailer(config.SMTP_URL, config.MAIL_FROM);
  return new ConsoleMailer();
}
