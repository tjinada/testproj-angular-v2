import { Router, Request, Response } from 'express';
import axios from 'axios';
import envsDashboardService from '../services/envs-dashboard.service';
import { requireAuth, requireSuperAdmin } from '../middleware/auth';
import { getLaunchDarklyFlags } from '../services/launchdarkly.service';

const router = Router();

router.get('/details', async (_req: Request, res: Response) => {
  try {
    const data = await envsDashboardService.getDetails();
    res.json(data);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/refresh', async (_req: Request, res: Response) => {
  try {
    // Start refresh but don't wait for it to complete
    envsDashboardService.forceRefresh();
    res.json({ message: 'Cache refresh initiated', status: 'success' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/environment/:envName', requireAuth, async (req: Request, res: Response) => {
  try {
    const { envName } = req.params;
    const environmentUpdates = req.body;
    
    if (!envName || typeof envName !== 'string') {
      return res.status(400).json({ error: 'Valid environment name is required' });
    }
    
    if (!environmentUpdates || Object.keys(environmentUpdates).length === 0) {
      return res.status(400).json({ error: 'Environment updates are required' });
    }
    
    const result = await envsDashboardService.upsertEnvironment(envName, environmentUpdates);
    
    res.json({ 
      message: `Environment ${envName} ${result.isNew ? 'created' : 'updated'} successfully`, 
      status: 'success' 
    });
  } catch (error: any) {
    console.error('Error updating environment:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/environment', requireAuth, async (req: Request, res: Response) => {
  try {
    const { envName, environmentConfig } = req.body;
    
    if (!envName || typeof envName !== 'string') {
      return res.status(400).json({ error: 'Valid environment name is required' });
    }
    
    if (!environmentConfig || Object.keys(environmentConfig).length === 0) {
      return res.status(400).json({ error: 'Environment configuration is required' });
    }
    
    // Validate required fields for new environment
    const requiredFields = ['isam_env', 'url'];
    const missingFields = requiredFields.filter(field => !environmentConfig[field]);
    
    if (missingFields.length > 0) {
      return res.status(400).json({ 
        error: `Missing required fields: ${missingFields.join(', ')}` 
      });
    }
    
    const result = await envsDashboardService.upsertEnvironment(envName, environmentConfig);
    
    res.json({ 
      message: `Environment ${envName} ${result.isNew ? 'created' : 'updated'} successfully`, 
      status: 'success' 
    });
  } catch (error: any) {
    console.error('Error creating environment:', error);
    res.status(500).json({ error: error.message });
  }
});

router.delete('/environment/:envName', requireAuth, requireSuperAdmin, async (req: Request, res: Response) => {
  try {
    const { envName } = req.params;
    
    if (!envName || typeof envName !== 'string') {
      return res.status(400).json({ error: 'Valid environment name is required' });
    }
    
    await envsDashboardService.deleteEnvironment(envName);
    
    res.json({ 
      message: `Environment ${envName} deleted successfully`, 
      status: 'success' 
    });
  } catch (error: any) {
    console.error('Error deleting environment:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/environment/:envName/flags', async (req: Request, res: Response) => {
  try {
    const envName = String(req.params.envName);
    const dashboard = await envsDashboardService.getDetails();
    const environment = dashboard.environments[envName];
      if (!environment?.url) {
        res.status(404).json({ error: 'Environment URL not found' });
        return;
      }

      const hostname = new URL(environment.url).hostname;
      const flags = await getLaunchDarklyFlags(envName, hostname);
      res.json({ status: 'success', flags });

   
  } catch (error) {
    if (axios.isAxiosError(error)) {
      // Log request/response details only — never error.config (contains the Authorization header).
      console.error('[LaunchDarkly] Request failed', {
        method: error.config?.method?.toUpperCase(),
        url: error.config?.url,
        code: error.code,
        status: error.response?.status,
        statusText: error.response?.statusText,
        data: error.response?.data,
        message: error.message,
      });
    } else {
      // Non-HTTP failures: missing env config, Zod schema mismatch, bad environment URL, etc.
      console.error('[LaunchDarkly] Fetch failed', error);
    }
    res.status(500).json({ error: 'Unable to load LaunchDarkly flags.' });
  }
});

export default router;
