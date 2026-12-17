export interface AuthPayload {
  userId: string;
  restaurantId: string | null;
  role: 'super_admin' | 'owner' | 'cashier' | 'kitchen';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}
