export async function* paginateSupabasePages(buildPage, pageSize = 1000) {
  if (!Number.isInteger(pageSize) || pageSize <= 0) {
    throw new Error("Supabase page size must be a positive integer.");
  }

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await buildPage(from, from + pageSize - 1);
    if (error) throw error;

    const rows = data ?? [];
    yield rows;
    if (rows.length < pageSize) return;
  }
}
