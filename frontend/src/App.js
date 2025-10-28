import React, { useState } from 'react';
import axios from 'axios';
import { 
  Upload, Briefcase, TrendingUp, CheckCircle, 
  XCircle, AlertCircle, Download, Trash2, FileText 
} from 'lucide-react';
import './App.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';

function App() {
  const [resume, setResume] = useState('');
  const [resumeFile, setResumeFile] = useState(null);
  const [jobs, setJobs] = useState(['', '', '', '', '']);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [fileType, setFileType] = useState(''); // 'text' or 'pdf'

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const fileName = file.name.toLowerCase();
    
    // Check if it's a PDF
    if (fileName.endsWith('.pdf')) {
      setResumeFile(file);
      setResume(''); // Clear text input
      setUploadedFileName(file.name);
      setFileType('pdf');
      setError('');
      return;
    }

    // Handle text files (.txt, .md)
    if (fileName.endsWith('.txt') || fileName.endsWith('.md')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setResume(event.target.result);
        setResumeFile(null);
        setUploadedFileName(file.name);
        setFileType('text');
        setError('');
      };
      reader.onerror = () => {
        setError('Failed to read file. Please try again.');
      };
      reader.readAsText(file);
      return;
    }

    setError('Please upload a PDF, TXT, or MD file');
  };

  const clearAllData = () => {
    if (window.confirm('Are you sure you want to clear all data?')) {
      setResume('');
      setResumeFile(null);
      setJobs(['', '', '', '', '']);
      setResults(null);
      setUploadedFileName('');
      setFileType('');
      setError('');
    }
  };

  const analyzeMatches = async () => {
    setError('');
    
    // Check if resume is provided (either text or file)
    if (!resume.trim() && !resumeFile) {
      setError('Please enter your resume or upload a file');
      return;
    }

    const validJobs = jobs.filter(j => j.trim().length > 0);
    if (validJobs.length === 0) {
      setError('Please enter at least one job description');
      return;
    }

    setLoading(true);

    try {
      // Prepare job descriptions
      const jobDescriptions = validJobs.map((job, idx) => ({
        id: idx + 1,
        content: job,
        title: extractJobTitle(job)
      }));

      let response;

      // If PDF file, use multipart/form-data
      if (resumeFile && fileType === 'pdf') {
        const formData = new FormData();
        formData.append('resume_file', resumeFile);
        formData.append('jobs_json', JSON.stringify(jobDescriptions));

        response = await axios.post(`${API_URL}/analyze-pdf`, formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        });
      } else {
        // Use text-based endpoint
        response = await axios.post(`${API_URL}/analyze`, {
          resume: resume,
          jobs: jobDescriptions
        });
      }

      setResults(response.data);
      setLoading(false);

      // Scroll to results
      setTimeout(() => {
        document.getElementById('results')?.scrollIntoView({ 
          behavior: 'smooth', 
          block: 'nearest' 
        });
      }, 100);

    } catch (err) {
      console.error('Analysis error:', err);
      setError(
        err.response?.data?.detail || 
        'Analysis failed. Please check if the backend server is running.'
      );
      setLoading(false);
    }
  };

  const extractJobTitle = (jobText) => {
    const lines = jobText.split('\n').filter(l => l.trim());
    if (lines.length > 0) {
      const firstLine = lines[0].trim();
      if (firstLine.length < 100) return firstLine;
    }
    return jobText.substring(0, 60) + '...';
  };

  const exportResults = () => {
    if (!results) return;

    const reportData = {
      generatedAt: new Date().toISOString(),
      resumeFileName: uploadedFileName || 'Pasted Resume',
      fileType: fileType,
      ...results
    };

    const blob = new Blob([JSON.stringify(reportData, null, 2)], { 
      type: 'application/json' 
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-match-report-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getScoreColor = (score) => {
    if (score >= 70) return 'bg-green-500';
    if (score >= 50) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  const getScoreBadgeColor = (score) => {
    if (score >= 70) return 'bg-green-100 text-green-800';
    if (score >= 50) return 'bg-yellow-100 text-yellow-800';
    return 'bg-red-100 text-red-800';
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-500 p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8 md:mb-12">
          <div className="flex items-center justify-center mb-4">
            <Briefcase className="w-12 h-12 md:w-16 md:h-16 text-white mr-3" />
            <h1 className="text-3xl md:text-5xl font-bold text-white">
              Resume → Job Matcher
            </h1>
          </div>
          <p className="text-lg md:text-xl text-white/90 max-w-2xl mx-auto">
            AI-powered career matching with NLP and semantic analysis
          </p>
        </div>

        {/* Main Input Section */}
        <div className="bg-white rounded-2xl shadow-2xl p-6 md:p-8 mb-8">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-800 flex items-center">
              <FileText className="w-6 h-6 mr-2 text-indigo-600" />
              Your Information
            </h2>
            {(resume || resumeFile || jobs.some(j => j)) && (
              <button
                onClick={clearAllData}
                className="flex items-center gap-2 px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Clear All
              </button>
            )}
          </div>

          {/* Resume Input */}
          <div className="mb-8">
            <label className="block text-lg font-semibold text-gray-700 mb-3">
              📄 Your Resume
            </label>
            <div className="space-y-4">
              <div className="flex items-center gap-4 flex-wrap">
                <label className="flex items-center gap-2 px-4 py-2 bg-indigo-100 text-indigo-700 rounded-lg cursor-pointer hover:bg-indigo-200 transition-colors">
                  <Upload className="w-5 h-5" />
                  Upload PDF or Text
                  <input
                    type="file"
                    accept=".pdf,.txt,.md"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
                {uploadedFileName && (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-600">
                      📎 {uploadedFileName}
                    </span>
                    {fileType === 'pdf' && (
                      <span className="px-2 py-1 bg-red-100 text-red-700 text-xs rounded-full font-medium">
                        PDF
                      </span>
                    )}
                  </div>
                )}
              </div>
              
              {!resumeFile && (
                <textarea
                  value={resume}
                  onChange={(e) => setResume(e.target.value)}
                  rows={8}
                  placeholder="Paste your resume here... Include skills, experience, education, and qualifications."
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-lg focus:border-indigo-500 focus:outline-none transition-colors resize-none"
                />
              )}
              
              {resumeFile && (
                <div className="p-4 bg-indigo-50 border-2 border-indigo-200 rounded-lg">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <FileText className="w-8 h-8 text-indigo-600" />
                      <div>
                        <p className="font-medium text-gray-800">{uploadedFileName}</p>
                        <p className="text-sm text-gray-600">PDF file ready for analysis</p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setResumeFile(null);
                        setUploadedFileName('');
                        setFileType('');
                      }}
                      className="text-red-600 hover:text-red-800"
                    >
                      <XCircle className="w-6 h-6" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Job Descriptions */}
          <div className="mb-6">
            <label className="block text-lg font-semibold text-gray-700 mb-3">
              💼 Job Descriptions (up to 5)
            </label>
            <div className="space-y-3">
              {jobs.map((job, idx) => (
                <textarea
                  key={idx}
                  value={job}
                  onChange={(e) => {
                    const newJobs = [...jobs];
                    newJobs[idx] = e.target.value;
                    setJobs(newJobs);
                  }}
                  rows={3}
                  placeholder={`Job ${idx + 1}: Paste full job description here...`}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-lg focus:border-indigo-500 focus:outline-none transition-colors resize-none"
                />
              ))}
            </div>
          </div>

          {error && (
            <div className="mb-6 p-4 bg-red-50 border-l-4 border-red-500 text-red-700 rounded">
              <div className="flex items-center">
                <AlertCircle className="w-5 h-5 mr-2" />
                {error}
              </div>
            </div>
          )}

          <button
            onClick={analyzeMatches}
            disabled={loading}
            className="w-full py-4 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold rounded-lg hover:from-indigo-700 hover:to-purple-700 transition-all transform hover:scale-[1.02] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Analyzing with AI...
              </>
            ) : (
              <>
                <TrendingUp className="w-5 h-5" />
                Analyze Matches
              </>
            )}
          </button>
        </div>

        {/* Results Section */}
        {results && (
          <div id="results">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl md:text-3xl font-bold text-white">
                🎯 Top 3 Job Matches
              </h2>
              <button
                onClick={exportResults}
                className="flex items-center gap-2 px-4 py-2 bg-white text-indigo-600 rounded-lg hover:bg-gray-100 transition-colors"
              >
                <Download className="w-4 h-4" />
                Export
              </button>
            </div>

            {/* Resume Skills Summary */}
            {results.resumeSkills && (
              <div className="bg-white rounded-2xl shadow-2xl p-6 mb-6">
                <h3 className="text-xl font-bold text-gray-800 mb-4">
                  📊 Your Skills Profile
                </h3>
                <div className="grid md:grid-cols-3 gap-4">
                  <div>
                    <h4 className="font-semibold text-gray-700 mb-2">Technical Skills</h4>
                    <p className="text-2xl font-bold text-indigo-600">
                      {results.resumeSkills.technical.length}
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-gray-700 mb-2">Soft Skills</h4>
                    <p className="text-2xl font-bold text-purple-600">
                      {results.resumeSkills.soft.length}
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-gray-700 mb-2">Education Keywords</h4>
                    <p className="text-2xl font-bold text-pink-600">
                      {results.resumeSkills.education.length}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-6">
              {results.matches.map((match, idx) => (
                <div key={match.id} className="bg-white rounded-2xl shadow-2xl overflow-hidden">
                  {/* Header */}
                  <div className="bg-gradient-to-r from-indigo-600 to-purple-600 p-6 relative">
                    <div className="absolute top-4 right-4 bg-white text-indigo-600 font-bold text-xl px-4 py-2 rounded-full">
                      #{idx + 1}
                    </div>
                    <h3 className="text-xl md:text-2xl font-bold text-white pr-20 mb-2">
                      {match.title}
                    </h3>
                    <div className="flex items-center gap-2">
                      <span className="text-white/90 text-sm">Overall Match:</span>
                      <span className={`px-3 py-1 rounded-full text-sm font-bold ${getScoreBadgeColor(match.score)} bg-white`}>
                        {match.score}%
                      </span>
                    </div>
                  </div>

                  <div className="p-6">
                    {/* Score Breakdown */}
                    <div className="mb-6">
                      <h4 className="font-semibold text-gray-800 mb-3">Score Breakdown</h4>
                      <div className="space-y-3">
                        <div>
                          <div className="flex justify-between text-sm mb-1">
                            <span>Technical Skills (40%)</span>
                            <span className="font-semibold">{match.technicalMatch}%</span>
                          </div>
                          <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${getScoreColor(match.technicalMatch)} transition-all duration-1000`}
                              style={{ width: `${match.technicalMatch}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-sm mb-1">
                            <span>Semantic Match (35%)</span>
                            <span className="font-semibold">{match.semanticMatch}%</span>
                          </div>
                          <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${getScoreColor(match.semanticMatch)} transition-all duration-1000`}
                              style={{ width: `${match.semanticMatch}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-sm mb-1">
                            <span>Soft Skills (10%)</span>
                            <span className="font-semibold">{match.softSkillsMatch}%</span>
                          </div>
                          <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${getScoreColor(match.softSkillsMatch)} transition-all duration-1000`}
                              style={{ width: `${match.softSkillsMatch}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Matched Skills */}
                    <div className="grid md:grid-cols-2 gap-6 mb-6">
                      {match.matchedTechnical.length > 0 && (
                        <div>
                          <h4 className="font-semibold text-gray-800 mb-3 flex items-center">
                            <CheckCircle className="w-5 h-5 text-green-500 mr-2" />
                            Matched Technical Skills
                          </h4>
                          <div className="flex flex-wrap gap-2">
                            {match.matchedTechnical.map((skill, i) => (
                              <span
                                key={i}
                                className="px-3 py-1 bg-green-100 text-green-800 rounded-full text-sm font-medium"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {match.matchedSoft.length > 0 && (
                        <div>
                          <h4 className="font-semibold text-gray-800 mb-3 flex items-center">
                            <CheckCircle className="w-5 h-5 text-blue-500 mr-2" />
                            Matched Soft Skills
                          </h4>
                          <div className="flex flex-wrap gap-2">
                            {match.matchedSoft.map((skill, i) => (
                              <span
                                key={i}
                                className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm font-medium"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Skill Gaps */}
                    {(match.missingTechnical.length > 0 || match.missingSoft.length > 0) && (
                      <div className="bg-amber-50 border-l-4 border-amber-500 p-4 rounded">
                        <h4 className="font-semibold text-amber-900 mb-3 flex items-center">
                          <XCircle className="w-5 h-5 text-amber-600 mr-2" />
                          Skills to Develop
                        </h4>
                        <div className="space-y-2">
                          {match.missingTechnical.length > 0 && (
                            <div>
                              <p className="text-sm text-amber-800 font-medium mb-1">Technical:</p>
                              <div className="flex flex-wrap gap-2">
                                {match.missingTechnical.map((skill, i) => (
                                  <span
                                    key={i}
                                    className="px-2 py-1 bg-amber-100 text-amber-800 rounded text-sm"
                                  >
                                    {skill}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          {match.missingSoft.length > 0 && (
                            <div>
                              <p className="text-sm text-amber-800 font-medium mb-1">Soft Skills:</p>
                              <div className="flex flex-wrap gap-2">
                                {match.missingSoft.map((skill, i) => (
                                  <span
                                    key={i}
                                    className="px-2 py-1 bg-amber-100 text-amber-800 rounded text-sm"
                                  >
                                    {skill}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;