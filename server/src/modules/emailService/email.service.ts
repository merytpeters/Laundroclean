import nunjucks from 'nunjucks';
import { Resend } from 'resend';
import config from '../../config/config.js';

export default class EmailService {
    private resend = new Resend(config.RESEND_API_KEY);

    private async send(template: string, params: Record<string, string>, email: string, subject: string) {
        const html = nunjucks.render(template, params);
        const result = await this.resend.emails.send({
            from: config.EMAIL_FROM,
            to: email,
            subject,
            html,
        });

        if (result.error) {
            throw new Error(`Failed to send ${template}: ${result.error.message}`);
        }

        return result;
    }

    async sendPasswordResetEmail(email: string, firstname: string, resetUrl: string) {
        return this.send(
            'password-reset.html',
            { firstname, resetUrl },
            email,
            `Reset Your ${config.APP_NAME} Password`
        );
    }

    async sendVerificationEmail(email: string, firstname: string, verificationUrl: string) {
        return this.send(
            'verify-email.html',
            { firstname, verificationUrl, appName: config.APP_NAME },
            email,
            `Verify Your ${config.APP_NAME} Email`
        );
    }
}
