import { useProjects } from '../projects/store'
import { useView } from '../app-view'
import { planToScene, type Plan } from './plan'

/** Save the plan as a new project and open it in the workspace. */
export async function startPlanProject(plan: Plan, name: string): Promise<void> {
  try {
    await useProjects.getState().startProject(planToScene(plan, name), name)
  } catch {
    // The server is unreachable. The plan is already open and kept on this device; let go of the
    // project that was open before, or the next autosave would write this plan over it.
    useProjects.setState({ currentId: null, status: 'offline' })
  }
  useView.getState().setView('workspace')
}
