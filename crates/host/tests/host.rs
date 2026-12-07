//! The host's integration tests, one binary: each module drives real `fake_agent` processes
//! through one part of the host at its public interface (`HostHandle`, the subscriptions, the
//! files in the matter folder). Every test owns a folder under the temp folder and moves time
//! only with `ManualClock`.
//!
//! A test crate root resolves modules beside itself, so each submodule in `host/` names its
//! path. Each carries `#[cfg(test)]` so clippy treats its helpers as test code.
//!
//! `fake_agent` is built only in a workspace run:
//! `cargo nextest run --workspace -E 'package(clauseo-host)'`.

#[cfg(test)]
#[path = "host/add_skill.rs"]
mod add_skill;
#[cfg(test)]
#[path = "host/observe.rs"]
mod observe;
#[cfg(test)]
#[path = "host/support.rs"]
mod support;
#[cfg(test)]
#[path = "host/write.rs"]
mod write;

#[cfg(test)]
#[path = "host/adopt.rs"]
mod adopt;
#[cfg(test)]
#[path = "host/agent_homes.rs"]
mod agent_homes;
#[cfg(test)]
#[path = "host/agent_name.rs"]
mod agent_name;
#[cfg(test)]
#[path = "host/agent_switch.rs"]
mod agent_switch;
#[cfg(test)]
#[path = "host/agent_switch_back.rs"]
mod agent_switch_back;
#[cfg(test)]
#[path = "host/ask_user_question.rs"]
mod ask_user_question;
#[cfg(test)]
#[path = "host/blackline.rs"]
mod blackline;
#[cfg(test)]
#[path = "host/blackline_crossed.rs"]
mod blackline_crossed;
#[cfg(test)]
#[path = "host/blackline_partial.rs"]
mod blackline_partial;
#[cfg(test)]
#[path = "host/blackline_parts.rs"]
mod blackline_parts;
#[cfg(test)]
#[path = "host/blobs.rs"]
mod blobs;
#[cfg(test)]
#[path = "host/browser.rs"]
mod browser;
#[cfg(test)]
#[path = "host/browser_claude.rs"]
mod browser_claude;
#[cfg(test)]
#[path = "host/browser_codex.rs"]
mod browser_codex;
#[cfg(test)]
#[path = "host/browser_install.rs"]
mod browser_install;
#[cfg(test)]
#[path = "host/browser_policy.rs"]
mod browser_policy;
#[cfg(test)]
#[path = "host/browser_shell.rs"]
mod browser_shell;
#[cfg(test)]
#[path = "host/came_back.rs"]
mod came_back;
#[cfg(test)]
#[path = "host/came_back_marker.rs"]
mod came_back_marker;
#[cfg(test)]
#[path = "host/cancel.rs"]
mod cancel;
#[cfg(test)]
#[path = "host/cancel_leftovers.rs"]
mod cancel_leftovers;
#[cfg(test)]
#[path = "host/claude_mcp_startup.rs"]
mod claude_mcp_startup;
#[cfg(test)]
#[path = "host/claude_mode.rs"]
mod claude_mode;
#[cfg(test)]
#[path = "host/claude_sandbox.rs"]
mod claude_sandbox;
#[cfg(test)]
#[path = "host/clear_env.rs"]
mod clear_env;
#[cfg(test)]
#[path = "host/copied_folder.rs"]
mod copied_folder;
#[cfg(test)]
#[path = "host/start_refused_log.rs"]
mod start_refused_log;
#[cfg(test)]
#[path = "host/web_sources.rs"]
mod web_sources;

#[cfg(test)]
#[path = "host/code_mode.rs"]
mod code_mode;
#[cfg(test)]
#[path = "host/code_mode_model.rs"]
mod code_mode_model;
#[cfg(test)]
#[path = "host/codex.rs"]
mod codex;
#[cfg(test)]
#[path = "host/codex_cap.rs"]
mod codex_cap;
#[cfg(test)]
#[path = "host/codex_fence.rs"]
mod codex_fence;
#[cfg(test)]
#[path = "host/codex_folder.rs"]
mod codex_folder;
#[cfg(test)]
#[path = "host/codex_guard.rs"]
mod codex_guard;
#[cfg(test)]
#[path = "host/codex_mcp_startup.rs"]
mod codex_mcp_startup;
#[cfg(test)]
#[path = "host/codex_mcp_startup_log.rs"]
mod codex_mcp_startup_log;
#[cfg(test)]
#[path = "host/codex_options.rs"]
mod codex_options;
#[cfg(test)]
#[path = "host/codex_plans.rs"]
mod codex_plans;
#[cfg(test)]
#[path = "host/commands.rs"]
mod commands;
#[cfg(test)]
#[path = "host/compaction.rs"]
mod compaction;

#[cfg(test)]
#[path = "host/case_law.rs"]
mod case_law;
#[cfg(test)]
#[path = "host/case_law_hint.rs"]
mod case_law_hint;
#[cfg(test)]
#[path = "host/case_law_sources.rs"]
mod case_law_sources;
#[cfg(test)]
#[path = "host/connector_keychain.rs"]
mod connector_keychain;
#[cfg(test)]
#[path = "host/connector_money.rs"]
mod connector_money;
#[cfg(test)]
#[path = "host/connector_no_key.rs"]
mod connector_no_key;
#[cfg(test)]
#[path = "host/connector_outcomes.rs"]
mod connector_outcomes;
#[cfg(test)]
#[path = "host/connector_paid.rs"]
mod connector_paid;
#[cfg(test)]
#[path = "host/connector_pay_link.rs"]
mod connector_pay_link;
#[cfg(test)]
#[path = "host/connector_races.rs"]
mod connector_races;
#[cfg(test)]
#[path = "host/connector_recharge.rs"]
mod connector_recharge;
#[cfg(test)]
#[path = "host/connector_resume_order.rs"]
mod connector_resume_order;
#[cfg(test)]
#[path = "host/connector_rig.rs"]
mod connector_rig;
#[cfg(test)]
#[path = "host/connector_state.rs"]
mod connector_state;
#[cfg(test)]
#[path = "host/connectors.rs"]
mod connectors;
#[cfg(test)]
#[path = "host/counts.rs"]
mod counts;
// Its one test makes symlinks, so the module is Unix-only.
#[cfg(test)]
#[path = "host/allowed_integrity.rs"]
mod allowed_integrity;
#[cfg(test)]
#[path = "host/allowed_saving.rs"]
mod allowed_saving;
#[cfg(test)]
#[path = "host/allowed_sites.rs"]
mod allowed_sites;
#[cfg(test)]
#[path = "host/allowed_stores.rs"]
mod allowed_stores;
#[cfg(all(test, unix))]
#[path = "host/data_fence.rs"]
mod data_fence;
#[cfg(all(test, unix))]
#[path = "host/data_fence_tool_shell.rs"]
mod data_fence_tool_shell;
#[cfg(test)]
#[path = "host/documents_later.rs"]
mod documents_later;
#[cfg(test)]
#[path = "host/e2e_scenarios.rs"]
mod e2e_scenarios;
#[cfg(test)]
#[path = "host/egress.rs"]
mod egress;
#[cfg(test)]
#[path = "host/egress_allow.rs"]
mod egress_allow;
#[cfg(test)]
#[path = "host/egress_block.rs"]
mod egress_block;
#[cfg(test)]
#[path = "host/egress_wait.rs"]
mod egress_wait;
#[cfg(test)]
#[path = "host/elicitation_withheld.rs"]
mod elicitation_withheld;
#[cfg(test)]
#[path = "host/first_read.rs"]
mod first_read;
#[cfg(test)]
#[path = "host/folder_query.rs"]
mod folder_query;
#[cfg(test)]
#[path = "host/folder_support.rs"]
mod folder_support;
#[cfg(test)]
#[path = "host/forced_ask.rs"]
mod forced_ask;
#[cfg(test)]
#[path = "host/forget.rs"]
mod forget;
#[cfg(test)]
#[path = "host/guard_hook.rs"]
mod guard_hook;
#[cfg(test)]
#[path = "host/guard_record.rs"]
mod guard_record;
#[cfg(test)]
#[path = "host/hindi.rs"]
mod hindi;
#[cfg(test)]
#[path = "host/hold_appends.rs"]
mod hold_appends;
#[cfg(test)]
#[path = "host/hold_reasons.rs"]
mod hold_reasons;
#[cfg(test)]
#[path = "host/idle_stop.rs"]
mod idle_stop;
#[cfg(test)]
#[path = "host/idle_stop_during.rs"]
mod idle_stop_during;
#[cfg(test)]
#[path = "host/import.rs"]
mod import;
#[cfg(test)]
#[path = "host/key_retry.rs"]
mod key_retry;
#[path = "host/key_unreadable.rs"]
mod key_unreadable;
#[cfg(test)]
#[path = "host/keys_loading.rs"]
mod keys_loading;
#[cfg(test)]
#[path = "host/launch_folder.rs"]
mod launch_folder;
#[cfg(test)]
#[path = "host/launch_refused.rs"]
mod launch_refused;
#[cfg(test)]
#[path = "host/limits.rs"]
mod limits;
#[cfg(test)]
#[path = "host/limits_asks.rs"]
mod limits_asks;
#[cfg(test)]
#[path = "host/limits_forget.rs"]
mod limits_forget;
#[cfg(test)]
#[path = "host/limits_host.rs"]
mod limits_host;
#[cfg(test)]
#[path = "host/limits_login.rs"]
mod limits_login;
#[cfg(test)]
#[path = "host/limits_pending.rs"]
mod limits_pending;
#[cfg(test)]
#[path = "host/limits_plan_added.rs"]
mod limits_plan_added;
#[cfg(test)]
#[path = "host/limits_sandbox.rs"]
mod limits_sandbox;
#[cfg(test)]
#[path = "host/limits_stop.rs"]
mod limits_stop;
#[cfg(test)]
#[path = "host/list_agents.rs"]
mod list_agents;
#[cfg(test)]
#[path = "host/lists.rs"]
mod lists;
#[cfg(test)]
#[path = "host/lists_folder.rs"]
mod lists_folder;
#[cfg(test)]
#[path = "host/load_line_cap.rs"]
mod load_line_cap;
#[cfg(test)]
#[path = "host/locate.rs"]
mod locate;
#[cfg(test)]
#[path = "host/log_file.rs"]
mod log_file;
#[cfg(test)]
#[path = "host/login_check.rs"]
mod login_check;
#[cfg(test)]
#[path = "host/login_shared.rs"]
mod login_shared;
#[cfg(test)]
#[path = "host/long_paths.rs"]
mod long_paths;
#[cfg(test)]
#[path = "host/matters.rs"]
mod matters;
#[cfg(test)]
#[path = "host/max_prompt_reopen.rs"]
mod max_prompt_reopen;
#[cfg(test)]
#[path = "host/mcp.rs"]
mod mcp;
#[cfg(test)]
#[path = "host/mcp_import.rs"]
mod mcp_import;
#[cfg(test)]
#[path = "host/mcp_keychain.rs"]
mod mcp_keychain;
#[cfg(test)]
#[path = "host/mcp_remote.rs"]
mod mcp_remote;
#[cfg(test)]
#[path = "host/mcp_sign_in.rs"]
mod mcp_sign_in;
#[cfg(test)]
#[path = "host/mcp_tools.rs"]
mod mcp_tools;
#[cfg(test)]
#[path = "host/mcp_tools_confirm.rs"]
mod mcp_tools_confirm;
#[cfg(test)]
#[path = "host/mcp_tools_failures.rs"]
mod mcp_tools_failures;
#[cfg(test)]
#[path = "host/mcp_trust.rs"]
mod mcp_trust;
#[cfg(test)]
#[path = "host/not_allowed.rs"]
mod not_allowed;
#[cfg(all(test, unix))]
#[path = "host/outside_matter.rs"]
mod outside_matter;
#[cfg(all(test, unix))]
#[path = "host/outside_told.rs"]
mod outside_told;
#[cfg(test)]
#[path = "host/oversize_live.rs"]
mod oversize_live;
#[cfg(test)]
#[path = "host/own_logout.rs"]
mod own_logout;
#[cfg(test)]
#[path = "host/packs.rs"]
mod packs;
#[cfg(test)]
#[path = "host/packs_log.rs"]
mod packs_log;
#[cfg(test)]
#[path = "host/packs_timing.rs"]
mod packs_timing;
#[cfg(test)]
#[path = "host/papers.rs"]
mod papers;
#[cfg(test)]
#[path = "host/program_tool.rs"]
mod program_tool;
#[cfg(test)]
#[path = "host/program_tool_reinstall.rs"]
mod program_tool_reinstall;
#[cfg(test)]
#[path = "host/suggested_tool.rs"]
mod suggested_tool;
#[cfg(test)]
#[path = "host/too_long.rs"]
mod too_long;
#[cfg(test)]
#[path = "host/too_long_log.rs"]
mod too_long_log;
// Every test here waits for a live folder watch, which Windows does not have (decision record
// 0055); the turn rig's `papers` tests cover Windows' re-list at an answer's end on every OS.
#[cfg(test)]
#[path = "host/add_skills.rs"]
mod add_skills;
#[cfg(test)]
#[path = "host/addons/mod.rs"]
mod addons;
#[cfg(test)]
#[path = "host/agent_update_hold.rs"]
mod agent_update_hold;
#[cfg(test)]
#[path = "host/own_turn.rs"]
mod own_turn;
#[cfg(test)]
#[path = "host/own_turn_cancel.rs"]
mod own_turn_cancel;
#[cfg(not(windows))]
#[cfg(test)]
#[path = "host/papers_live.rs"]
mod papers_live;
#[cfg(test)]
#[path = "host/permissions.rs"]
mod permissions;
#[cfg(test)]
#[path = "host/pickers.rs"]
mod pickers;
#[cfg(test)]
#[path = "host/pickers_default.rs"]
mod pickers_default;
#[cfg(test)]
#[path = "host/pickers_early.rs"]
mod pickers_early;
#[cfg(test)]
#[path = "host/pickers_idle.rs"]
mod pickers_idle;
#[cfg(test)]
#[path = "host/pickers_kept.rs"]
mod pickers_kept;
#[cfg(test)]
#[path = "host/pickers_kept_picks.rs"]
mod pickers_kept_picks;
#[cfg(test)]
#[path = "host/pickers_kept_rows.rs"]
mod pickers_kept_rows;
#[cfg(test)]
#[path = "host/pickers_log.rs"]
mod pickers_log;
#[cfg(test)]
#[path = "host/pickers_probe.rs"]
mod pickers_probe;
#[cfg(test)]
#[path = "host/pickers_probe_login.rs"]
mod pickers_probe_login;
#[cfg(test)]
#[path = "host/pickers_probe_retry.rs"]
mod pickers_probe_retry;
#[cfg(test)]
#[path = "host/pickers_relaunch.rs"]
mod pickers_relaunch;
#[cfg(test)]
#[path = "host/pickers_relaunch_wait.rs"]
mod pickers_relaunch_wait;
#[cfg(test)]
#[path = "host/pickers_restart.rs"]
mod pickers_restart;
#[cfg(test)]
#[path = "host/pickers_seed.rs"]
mod pickers_seed;
#[cfg(test)]
#[path = "host/pickers_seed_log.rs"]
mod pickers_seed_log;
#[cfg(test)]
#[path = "host/pickers_turn.rs"]
mod pickers_turn;
#[cfg(test)]
#[path = "host/plan_note.rs"]
mod plan_note;
#[cfg(test)]
#[path = "host/privacy.rs"]
mod privacy;
#[cfg(test)]
#[path = "host/profile.rs"]
mod profile;
#[cfg(test)]
#[path = "host/profile_refresh.rs"]
mod profile_refresh;
#[cfg(test)]
#[path = "host/profile_rig.rs"]
mod profile_rig;
#[cfg(test)]
#[path = "host/protection.rs"]
mod protection;
#[cfg(test)]
#[path = "host/protection_edges.rs"]
mod protection_edges;
#[cfg(test)]
#[path = "host/protection_parked.rs"]
mod protection_parked;
#[cfg(test)]
#[path = "host/protection_rig.rs"]
mod protection_rig;
#[cfg(test)]
#[path = "host/python_path.rs"]
mod python_path;
#[cfg(test)]
#[path = "host/queue.rs"]
mod queue;
#[cfg(test)]
#[path = "host/queue_moves.rs"]
mod queue_moves;
#[cfg(test)]
#[path = "host/queue_restart.rs"]
mod queue_restart;
#[cfg(test)]
#[path = "host/rail.rs"]
mod rail;
#[cfg(test)]
#[path = "host/refusals.rs"]
mod refusals;
#[cfg(test)]
#[path = "host/relaunch.rs"]
mod relaunch;
#[cfg(test)]
#[path = "host/relocate.rs"]
mod relocate;
#[cfg(test)]
#[path = "host/restart.rs"]
mod restart;
#[cfg(test)]
#[path = "host/revisions.rs"]
mod revisions;
#[cfg(test)]
#[path = "host/revisions_real.rs"]
mod revisions_real;
#[cfg(test)]
#[path = "host/sample_matter.rs"]
mod sample_matter;
#[cfg(test)]
#[path = "host/search.rs"]
mod search;
#[cfg(test)]
#[path = "host/search_review.rs"]
mod search_review;
#[cfg(test)]
#[path = "host/settings.rs"]
mod settings;
#[cfg(test)]
#[path = "host/settings_entries.rs"]
mod settings_entries;
#[cfg(test)]
#[path = "host/share_reads.rs"]
mod share_reads;
#[cfg(test)]
#[path = "host/sign_in_hold.rs"]
mod sign_in_hold;
#[cfg(test)]
#[path = "host/site_blocked.rs"]
mod site_blocked;
#[cfg(test)]
#[path = "host/skill_server.rs"]
mod skill_server;
#[cfg(test)]
#[path = "host/skill_wait.rs"]
mod skill_wait;
#[cfg(test)]
#[path = "host/start_failure.rs"]
mod start_failure;
#[cfg(test)]
#[path = "host/steer.rs"]
mod steer;
#[cfg(test)]
#[path = "host/steer_at_head.rs"]
mod steer_at_head;
#[cfg(test)]
#[path = "host/steer_confirm.rs"]
mod steer_confirm;
#[cfg(test)]
#[path = "host/steer_grace.rs"]
mod steer_grace;
#[cfg(test)]
#[path = "host/steer_wait.rs"]
mod steer_wait;
#[cfg(test)]
#[path = "host/stop_for.rs"]
mod stop_for;
#[cfg(test)]
#[path = "host/stop_hold.rs"]
mod stop_hold;
#[cfg(test)]
#[path = "host/subscribe.rs"]
mod subscribe;
#[cfg(test)]
#[path = "host/suggested_skills.rs"]
mod suggested_skills;
#[cfg(all(test, unix))]
#[path = "host/symlink.rs"]
mod symlink;
#[cfg(test)]
#[path = "host/together.rs"]
mod together;
#[cfg(test)]
#[path = "host/tool_switches.rs"]
mod tool_switches;
#[cfg(test)]
#[path = "host/tools.rs"]
mod tools;
#[cfg(test)]
#[path = "host/tools_seeds.rs"]
mod tools_seeds;

#[cfg(test)]
#[path = "host/lawyer_file.rs"]
mod lawyer_file;
#[cfg(test)]
#[path = "host/lawyer_file_log.rs"]
mod lawyer_file_log;
#[cfg(test)]
#[path = "host/lawyer_status.rs"]
mod lawyer_status;
#[cfg(test)]
#[path = "host/shell_folder.rs"]
mod shell_folder;
#[cfg(test)]
#[path = "host/titles.rs"]
mod titles;
#[cfg(test)]
#[path = "host/titles_restart.rs"]
mod titles_restart;
#[cfg(test)]
#[path = "host/triage.rs"]
mod triage;
#[cfg(test)]
#[path = "host/triage_wake.rs"]
mod triage_wake;
#[cfg(test)]
#[path = "host/turn.rs"]
mod turn;
#[cfg(test)]
#[path = "host/undo_note_more.rs"]
mod undo_note_more;
#[cfg(test)]
#[path = "host/undo_note_restart.rs"]
mod undo_note_restart;
#[cfg(test)]
#[path = "host/undo_preview.rs"]
mod undo_preview;
#[cfg(test)]
#[path = "host/update.rs"]
mod update;
#[cfg(test)]
#[path = "host/update_holds.rs"]
mod update_holds;
#[cfg(test)]
#[path = "host/update_install.rs"]
mod update_install;
#[cfg(test)]
#[path = "host/versions.rs"]
mod versions;
#[cfg(test)]
#[path = "host/views.rs"]
mod views;
#[cfg(test)]
#[path = "host/views_off.rs"]
mod views_off;
#[cfg(test)]
#[path = "host/views_turns.rs"]
mod views_turns;
#[cfg(test)]
#[path = "host/word_open.rs"]
mod word_open;

#[cfg(test)]
#[path = "host/unstarted.rs"]
mod unstarted;
#[cfg(test)]
#[path = "host/word_round_trip.rs"]
mod word_round_trip;
#[cfg(all(test, unix))]
#[path = "host/work_folder.rs"]
mod work_folder;
#[cfg(test)]
#[path = "host/writer.rs"]
mod writer;
