-- Add voting system for song requests
-- Create request_votes table to track individual votes
CREATE TABLE IF NOT EXISTS public.request_votes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
  guest_ip text NOT NULL, -- Track by IP to prevent duplicate votes
  vote_type text NOT NULL CHECK (vote_type IN ('up', 'down')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(request_id, guest_ip) -- One vote per IP per request
);

-- Add vote counts to requests table
ALTER TABLE public.requests 
ADD COLUMN IF NOT EXISTS upvotes integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS downvotes integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS priority_score integer DEFAULT 0;

-- Create index for efficient voting queries
CREATE INDEX IF NOT EXISTS request_votes_request_id_idx ON public.request_votes(request_id);
CREATE INDEX IF NOT EXISTS request_votes_guest_ip_idx ON public.request_votes(guest_ip);

-- Function to update vote counts and priority score
CREATE OR REPLACE FUNCTION public.update_request_vote_counts()
RETURNS TRIGGER AS $$
BEGIN
  -- Update vote counts
  UPDATE public.requests 
  SET 
    upvotes = (
      SELECT COUNT(*) 
      FROM public.request_votes 
      WHERE request_id = COALESCE(NEW.request_id, OLD.request_id) 
      AND vote_type = 'up'
    ),
    downvotes = (
      SELECT COUNT(*) 
      FROM public.request_votes 
      WHERE request_id = COALESCE(NEW.request_id, OLD.request_id) 
      AND vote_type = 'down'
    ),
    priority_score = (
      SELECT COUNT(*) 
      FROM public.request_votes 
      WHERE request_id = COALESCE(NEW.request_id, OLD.request_id) 
      AND vote_type = 'up'
    ) - (
      SELECT COUNT(*) 
      FROM public.request_votes 
      WHERE request_id = COALESCE(NEW.request_id, OLD.request_id) 
      AND vote_type = 'down'
    )
  WHERE id = COALESCE(NEW.request_id, OLD.request_id);
  
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically update vote counts
CREATE TRIGGER request_votes_after_change
AFTER INSERT OR UPDATE OR DELETE ON public.request_votes
FOR EACH ROW EXECUTE FUNCTION public.update_request_vote_counts();

-- Enable RLS on request_votes
ALTER TABLE public.request_votes ENABLE ROW LEVEL SECURITY;

-- Policy: Anyone can insert votes (tracked by IP)
CREATE POLICY "Anyone can vote on requests" ON public.request_votes
FOR INSERT WITH CHECK (true);

-- Policy: Anyone can read votes
CREATE POLICY "Anyone can read votes" ON public.request_votes
FOR SELECT USING (true);

-- Update existing requests to have default values
UPDATE public.requests 
SET upvotes = 0, downvotes = 0, priority_score = 0 
WHERE upvotes IS NULL OR downvotes IS NULL OR priority_score IS NULL;

