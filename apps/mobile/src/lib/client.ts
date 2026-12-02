import type { StoodleyClient } from '@stoodley/core';
import { supabase } from './supabase';

/** The typed client every @stoodley/core query takes: `listCourses(client)`. */
export const client: StoodleyClient = supabase;
