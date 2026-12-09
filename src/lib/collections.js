import { supabase } from './supabase'

export async function fetchActiveCollections() {
  if (!supabase) {
    throw new Error("The store isn't connected to its database yet. Check your Supabase environment variables.")
  }

  const { data, error } = await supabase
    .from('collections')
    .select('id, name, slug, description, display_order, show_on_home, is_active')
    .eq('is_active', true)
    .order('display_order', { ascending: true })

  if (error) throw error
  return data ?? []
}
