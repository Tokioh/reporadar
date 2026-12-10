-- Harden trigger function so it is never directly callable via PostgREST RPC
revoke all on function public.handle_repo_upvote_change() from public;
revoke all on function public.handle_repo_upvote_change() from anon;
revoke all on function public.handle_repo_upvote_change() from authenticated;
