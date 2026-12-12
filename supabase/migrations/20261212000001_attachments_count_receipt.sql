-- 2026-12-12: files for a stock count and a transfer's receipt.
--
-- attachmentFolder (src/lib/forms.ts) files the Owner's stock-count evidence (`stockAdjust`, the
-- Inventory count dialog) under `stockAdjust`, and a transfer's receipt (`transferReceive`, jotted
-- by a branch, or by the Owner for a branch) under `transferReceive`. The insert policy of
-- 20261002000003_attachments_storage.sql took neither, so those uploads failed with a 400.
--
--   folder                           written by              read by
--   stockAdjust                      Owner                   Owner, the uploader
--   transferReceive                  Owner and a branch      Owner, the uploader
--
-- A branch is scoped as for `pay`: it may write to the folder and reads only what it uploaded
-- (attachments_read_by_role, unchanged: the Owner reads every file).
-- attachments_insert_by_role as 20261002000003 defined it, with only those two folders added.
-- Guarded so the plain-postgres migration test still passes without a storage schema.
do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage schema not present, skipping the attachments policies';
    return;
  end if;

  drop policy if exists attachments_insert_by_role on storage.objects;
  execute $p$
    create policy attachments_insert_by_role on storage.objects for insert to authenticated with check (
      bucket_id = 'attachments'
      and exists (
        select 1 from public.profiles p
         where p.id = (select auth.uid()) and p.is_active
           and ((p.role::text = 'L1_OWNER' and (storage.foldername(objects.name))[1] in
               ('purchase', 'pay', 'foodivaConfirm', 'packingList', 'smokingInvoice', 'invoicePayment', 'meatPayment', 'legacy',
                'stockAdjust', 'transferReceive'))
             or (p.role::text = 'L1_OWNER' and (storage.foldername(objects.name))[1] = 'payroll')
             or (p.role::text = 'L2_BRANCH_ADMIN' and (storage.foldername(objects.name))[1] in ('pay', 'transferReceive')))
      )
    )
  $p$;
end $$;
