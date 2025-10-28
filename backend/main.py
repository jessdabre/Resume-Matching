from fastapi import FastAPI, HTTPException, File, UploadFile, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import spacy
from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_similarity
import numpy as np
import re
from collections import Counter
import PyPDF2
from io import BytesIO

app = FastAPI(title="Resume Job Matcher API")

# CORS middleware for React frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:3001"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load models (do this once at startup)
nlp = spacy.load("en_core_web_sm")
sentence_model = SentenceTransformer('all-MiniLM-L6-v2')

# Request/Response models
class JobDescription(BaseModel):
    id: int
    content: str
    title: Optional[str] = None

class AnalysisRequest(BaseModel):
    resume: str
    jobs: List[JobDescription]

class SkillMatch(BaseModel):
    technical: List[str]
    soft: List[str]
    education: List[str]

class MatchResult(BaseModel):
    id: int
    title: str
    score: float
    technicalMatch: float
    softSkillsMatch: float
    semanticMatch: float
    matchedTechnical: List[str]
    matchedSoft: List[str]
    missingTechnical: List[str]
    missingSoft: List[str]
    experienceMatch: Optional[bool]

class AnalysisResponse(BaseModel):
    matches: List[MatchResult]
    resumeSkills: SkillMatch

# Skill databases
TECHNICAL_SKILLS = [
    'python', 'javascript', 'java', 'c\\+\\+', 'c#', 'typescript', 'ruby', 'php', 'go', 'rust',
    'react', 'angular', 'vue\\.?js', 'svelte', 'next\\.?js',
    'node\\.?js', 'express', 'django', 'flask', 'fastapi', 'spring', 'asp\\.?net',
    'aws', 'azure', 'gcp', 'google cloud', 'docker', 'kubernetes', 'terraform',
    'sql', 'nosql', 'mongodb', 'postgresql', 'mysql', 'redis', 'elasticsearch',
    'git', 'github', 'gitlab', 'bitbucket', 'ci/cd', 'jenkins', 'travis',
    'machine learning', 'ml', 'ai', 'artificial intelligence', 'deep learning', 
    'nlp', 'computer vision', 'tensorflow', 'pytorch', 'keras', 'scikit-learn',
    'data science', 'data analytics', 'big data', 'hadoop', 'spark',
    'tableau', 'power bi', 'looker', 'excel', 'pandas', 'numpy',
    'agile', 'scrum', 'kanban', 'jira', 'confluence',
    'rest api', 'graphql', 'grpc', 'microservices', 'serverless',
    'devops', 'sre', 'linux', 'unix', 'bash', 'shell',
    'html', 'css', 'sass', 'less', 'tailwind', 'bootstrap',
    'webpack', 'vite', 'babel', 'redux', 'mobx', 'zustand',
    'mobile', 'ios', 'android', 'react native', 'flutter', 'swift', 'kotlin',
    'blockchain', 'ethereum', 'solidity', 'web3',
    'testing', 'jest', 'pytest', 'selenium', 'cypress',
    'security', 'oauth', 'jwt', 'encryption', 'penetration testing'
]

SOFT_SKILLS = [
    'leadership', 'team leadership', 'communication', 'verbal communication', 'written communication',
    'teamwork', 'collaboration', 'cross-functional', 'interpersonal',
    'problem solving', 'analytical', 'critical thinking', 'decision making',
    'project management', 'time management', 'organization', 'planning',
    'mentoring', 'coaching', 'training', 'teaching',
    'strategic', 'strategic thinking', 'innovation', 'creativity',
    'adaptability', 'flexibility', 'resilience',
    'presentation', 'public speaking', 'stakeholder management',
    'conflict resolution', 'negotiation', 'persuasion',
    'attention to detail', 'multitasking', 'prioritization'
]

EDUCATION_KEYWORDS = [
    'bachelor', 'master', 'phd', 'doctorate', 'mba', 'degree',
    'university', 'college', 'graduate', 'undergraduate',
    'certification', 'certified', 'diploma'
]

def extract_text_from_pdf(file_content: bytes) -> str:
    """Extract text from PDF file"""
    try:
        pdf_reader = PyPDF2.PdfReader(BytesIO(file_content))
        text = ""
        for page in pdf_reader.pages:
            text += page.extract_text() + "\n"
        return text.strip()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to parse PDF: {str(e)}")

def extract_skills(text: str, skill_list: List[str]) -> List[str]:
    """Extract skills from text using regex matching"""
    found_skills = set()
    text_lower = text.lower()
    
    for skill in skill_list:
        pattern = r'\b' + skill.replace('.', r'\.').replace('+', r'\+') + r'\b'
        if re.search(pattern, text_lower):
            # Normalize skill name for display
            normalized = skill.replace('\\', '').replace('.?', '.')
            
            # Capitalize properly
            if normalized in ['node.js', 'next.js', 'vue.js']:
                normalized = normalized.replace('js', 'JS')
            elif normalized in ['c++', 'c#']:
                normalized = normalized.upper()
            elif '.' not in normalized:
                normalized = ' '.join(word.capitalize() for word in normalized.split())
                
            found_skills.add(normalized)
    
    return sorted(list(found_skills))

def extract_years_of_experience(text: str) -> Optional[int]:
    """Extract years of experience from text"""
    patterns = [
        r'(\d+)\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:experience|exp)',
        r'(?:experience|exp)(?:\s+of)?\s+(\d+)\+?\s*(?:years?|yrs?)',
    ]
    
    for pattern in patterns:
        match = re.search(pattern, text.lower())
        if match:
            return int(match.group(1))
    
    return None

def extract_entities_with_spacy(text: str) -> dict:
    """Use spaCy for NER and additional entity extraction"""
    doc = nlp(text)
    
    entities = {
        'organizations': [],
        'education': [],
        'persons': [],
        'dates': []
    }
    
    for ent in doc.ents:
        if ent.label_ == 'ORG':
            entities['organizations'].append(ent.text)
        elif ent.label_ == 'PERSON':
            entities['persons'].append(ent.text)
        elif ent.label_ in ['DATE', 'TIME']:
            entities['dates'].append(ent.text)
    
    return entities

def calculate_semantic_similarity(resume_text: str, job_text: str) -> float:
    """Calculate semantic similarity using SBERT embeddings"""
    resume_embedding = sentence_model.encode([resume_text])
    job_embedding = sentence_model.encode([job_text])
    
    similarity = cosine_similarity(resume_embedding, job_embedding)[0][0]
    return float(similarity * 100)

def calculate_keyword_overlap(resume_text: str, job_text: str) -> float:
    """Calculate keyword overlap as additional metric"""
    stop_words = {
        'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
        'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'been',
        'be', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
        'should', 'could', 'may', 'might', 'must', 'can', 'this', 'that'
    }
    
    def get_words(text):
        words = re.findall(r'\b\w+\b', text.lower())
        return [w for w in words if len(w) > 2 and w not in stop_words]
    
    resume_words = set(get_words(resume_text))
    job_words = set(get_words(job_text))
    
    if not job_words:
        return 0.0
    
    overlap = len(resume_words & job_words)
    return (overlap / len(job_words)) * 100

def analyze_match(resume: str, job: JobDescription) -> MatchResult:
    """Perform comprehensive matching analysis"""
    
    # Extract skills from both
    resume_tech = set(extract_skills(resume, TECHNICAL_SKILLS))
    resume_soft = set(extract_skills(resume, SOFT_SKILLS))
    resume_edu = extract_skills(resume, EDUCATION_KEYWORDS)
    
    job_tech = set(extract_skills(job.content, TECHNICAL_SKILLS))
    job_soft = set(extract_skills(job.content, SOFT_SKILLS))
    
    # Calculate matches
    matched_tech = list(resume_tech & job_tech)
    matched_soft = list(resume_soft & job_soft)
    missing_tech = list(job_tech - resume_tech)[:5]
    missing_soft = list(job_soft - resume_soft)[:3]
    
    # Calculate scores
    tech_score = (len(matched_tech) / len(job_tech) * 100) if job_tech else 0
    soft_score = (len(matched_soft) / len(job_soft) * 100) if job_soft else 0
    
    # Semantic similarity using SBERT
    semantic_score = calculate_semantic_similarity(resume, job.content)
    
    # Keyword overlap as backup metric
    keyword_score = calculate_keyword_overlap(resume, job.content)
    
    # Weighted final score (prioritize technical and semantic)
    final_score = (
        tech_score * 0.40 +
        semantic_score * 0.35 +
        keyword_score * 0.15 +
        soft_score * 0.10
    )
    
    # Experience matching
    resume_exp = extract_years_of_experience(resume)
    job_exp = extract_years_of_experience(job.content)
    exp_match = None
    if resume_exp and job_exp:
        exp_match = resume_exp >= job_exp
    
    # Extract job title
    title = job.title or job.content.split('\n')[0][:80]
    
    return MatchResult(
        id=job.id,
        title=title,
        score=round(final_score, 1),
        technicalMatch=round(tech_score, 1),
        softSkillsMatch=round(soft_score, 1),
        semanticMatch=round(semantic_score, 1),
        matchedTechnical=matched_tech,
        matchedSoft=matched_soft,
        missingTechnical=missing_tech,
        missingSoft=missing_soft,
        experienceMatch=exp_match
    )

@app.get("/")
async def root():
    return {
        "message": "Resume Job Matcher API",
        "version": "1.0.0",
        "endpoints": {
            "/analyze": "POST - Analyze resume (text) against job descriptions",
            "/analyze-pdf": "POST - Analyze resume (PDF) against job descriptions",
            "/health": "GET - Health check"
        }
    }

@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "models": {
            "spacy": "loaded",
            "sentence_transformer": "loaded"
        }
    }

@app.post("/analyze", response_model=AnalysisResponse)
async def analyze_resume(request: AnalysisRequest):
    """
    Analyze resume against multiple job descriptions
    Returns top matches with detailed scoring
    """
    
    if not request.resume.strip():
        raise HTTPException(status_code=400, detail="Resume cannot be empty")
    
    if not request.jobs:
        raise HTTPException(status_code=400, detail="At least one job description required")
    
    try:
        # Extract resume skills for summary
        resume_skills = SkillMatch(
            technical=extract_skills(request.resume, TECHNICAL_SKILLS),
            soft=extract_skills(request.resume, SOFT_SKILLS),
            education=extract_skills(request.resume, EDUCATION_KEYWORDS)
        )
        
        # Analyze each job
        matches = []
        for job in request.jobs:
            if job.content.strip():
                match = analyze_match(request.resume, job)
                matches.append(match)
        
        # Sort by score (descending)
        matches.sort(key=lambda x: x.score, reverse=True)
        
        return AnalysisResponse(
            matches=matches[:3],  # Return top 3
            resumeSkills=resume_skills
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Analysis failed: {str(e)}")

@app.post("/analyze-pdf", response_model=AnalysisResponse)
async def analyze_resume_pdf(
    resume_file: UploadFile = File(...),
    jobs_json: str = Form(...)
):
    """
    Analyze PDF resume against multiple job descriptions
    
    Parameters:
    - resume_file: PDF file upload
    - jobs_json: JSON string of job descriptions
    """
    
    # Validate file type
    if not resume_file.filename.endswith('.pdf'):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted")
    
    try:
        # Read and extract text from PDF
        pdf_content = await resume_file.read()
        resume_text = extract_text_from_pdf(pdf_content)
        
        if not resume_text.strip():
            raise HTTPException(status_code=400, detail="Could not extract text from PDF")
        
        # Parse jobs JSON
        import json
        jobs_data = json.loads(jobs_json)
        jobs = [JobDescription(**job) for job in jobs_data]
        
        if not jobs:
            raise HTTPException(status_code=400, detail="At least one job description required")
        
        # Extract resume skills
        resume_skills = SkillMatch(
            technical=extract_skills(resume_text, TECHNICAL_SKILLS),
            soft=extract_skills(resume_text, SOFT_SKILLS),
            education=extract_skills(resume_text, EDUCATION_KEYWORDS)
        )
        
        # Analyze each job
        matches = []
        for job in jobs:
            if job.content.strip():
                match = analyze_match(resume_text, job)
                matches.append(match)
        
        # Sort by score (descending)
        matches.sort(key=lambda x: x.score, reverse=True)
        
        return AnalysisResponse(
            matches=matches[:3],
            resumeSkills=resume_skills
        )
        
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON in jobs_json field")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Analysis failed: {str(e)}")

if __name__ == "_main_":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)