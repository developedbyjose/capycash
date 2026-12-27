import { z } from 'zod'

export function errorMessage(e:unknown) {return e instanceof z.ZodError?'Some data is invalid. Check the dates, amounts, and required fields.':e instanceof Error?e.message:'Something went wrong. Please try again.'}
