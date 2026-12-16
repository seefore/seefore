// Imported first by a page that a content security policy keeps from making code out of text.
// zod decides whether to compile its checks when a schema is built, so this must run before any
// module that builds one. With it set, zod reads every value step by step and never asks the
// browser for a function made from a string, which such a policy would refuse and report.
import { config } from 'zod';

config({ jitless: true });
