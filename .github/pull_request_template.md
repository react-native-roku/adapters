<!-- For library changes, use the relevant prompts and delete the rest.
See ARCHITECTURE.md for who owns the operation and when to remove an override. -->

**Operation and owner**

What did the app need? What happened with the original library?

**Smallest change**

What binding, file or permission changes? Why does the next smaller option fail?

**Upstream cost**

Can the library stay unchanged? If a patch is unavoidable, explain each
upstream file, alternatives tried, and any new work for its maintainer.
Who tests future releases and removes the exception?

**Evidence**

Link the relevant checks for the action, failure and cleanup. State what still needs a device.

**Removal and rollback**

What result would let us drop the workaround? How do we restore the working versions?
