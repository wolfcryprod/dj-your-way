-- Create storage bucket for DJ photos
INSERT INTO storage.buckets (id, name, public) 
VALUES ('dj-photos', 'dj-photos', true)
ON CONFLICT (id) DO NOTHING;

-- Set up storage policies for public access to photos
CREATE POLICY "Public Access" ON storage.objects
FOR SELECT USING (bucket_id = 'dj-photos');

CREATE POLICY "Authenticated users can upload photos" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'dj-photos' 
  AND auth.role() = 'authenticated'
);

CREATE POLICY "Users can update their own photos" ON storage.objects
FOR UPDATE USING (
  bucket_id = 'dj-photos' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Users can delete their own photos" ON storage.objects
FOR DELETE USING (
  bucket_id = 'dj-photos' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

