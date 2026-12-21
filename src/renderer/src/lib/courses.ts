import { createContext, useContext } from 'react';
import type { Course } from '../../../shared/types';

/** Courses for the forms. Separate from the app context because the quick-add window uses the forms too. */
export const CoursesCtx = createContext<Course[]>([]);
export const useCourses = () => useContext(CoursesCtx);
