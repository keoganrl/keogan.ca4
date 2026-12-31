// Every module's question bank. Add a module's bank here when it is written;
// later quizzes pull their spaced review from these.
import type { QuestionBank } from '../lib/questions';
import type { ModuleId } from '../lib/syllabus';
import tour from './tour';

export const BANKS: Partial<Record<ModuleId, QuestionBank>> = {
  tour,
};
