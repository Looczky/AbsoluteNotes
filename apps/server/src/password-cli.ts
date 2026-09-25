import { hashPassword } from './modules/sessions';
// Read from stdin, so plaintext need not appear in shell history or process arguments.
let password = '';
for await (const chunk of process.stdin) password += String(chunk);
console.log(await hashPassword(password.replace(/\r?\n$/, '')));
