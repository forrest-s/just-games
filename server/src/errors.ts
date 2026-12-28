import type { NextFunction, Request, Response } from 'express';
import { DatabaseError } from 'pg';
import { ZodError } from 'zod';

// An error whose message is safe to send to the browser.
export class HttpError extends Error {
    status: number;

    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

export function describe(error: unknown): HttpError {
    if (error instanceof HttpError) return error;
    if (error instanceof ZodError) return new HttpError(400, 'Something in the request is not valid');
    if (error instanceof DatabaseError) {
        // The account was deleted while the request was on its way.
        if (error.code === '23503') return new HttpError(401, 'Not signed in');
        // The only thing two players can't both have is a name.
        if (error.constraint === 'players_name') return new HttpError(409, 'That name is taken');
        // One of the limits on what an account can store.
        if (error.code === '54000') return new HttpError(413, 'This account is full');
        // Values the database can't store, or that break one of its rules.
        if (/^(22|23514)/.test(error.code ?? '')) return new HttpError(400, 'Something in the request is not valid');
    }
    // Express's own errors, such as a body that is too large.
    const status = (error as { status?: unknown } | null)?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) return new HttpError(status, 'Bad request');
    return new HttpError(500, 'Something went wrong');
}

export function handleErrors(error: unknown, _request: Request, response: Response, next: NextFunction): void {
    if (response.headersSent) return next(error);
    const { status, message } = describe(error);
    if (status >= 500) console.error(error);
    response.status(status).json({ error: message });
}
