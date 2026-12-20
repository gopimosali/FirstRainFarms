import { serve } from 'inngest/next';
import { ALL_INNGEST_FUNCTIONS, inngest } from '@/lib/inngest/functions';

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: ALL_INNGEST_FUNCTIONS,
});
